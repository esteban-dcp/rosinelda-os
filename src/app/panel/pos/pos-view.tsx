"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/feedback";
import { formatCents } from "@/components/ui/format";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { flyTo } from "@/components/ui/celebrate";
import { BagIcon, ConeIcon, PlusIcon, SearchIcon } from "@/components/ui/icons";
import { INDICATOR_BASE, useSlidingIndicator } from "@/components/ui/use-sliding-indicator";
import { ProductVisual } from "@/components/product-visual";
import { productVisual } from "@/components/product-visual-data";
import type { Role } from "@/lib/auth/permissions";
import { assertWithinCashierCap, formatBps, resolveManualDiscount, type ManualDiscountInput } from "@/lib/domain/discount";
import { DomainError } from "@/lib/domain/errors";
import type { LoyaltyRewardInput } from "@/lib/domain/totals";
import type { PosCatalog, PosProduct } from "@/lib/services/pos-catalog";
import {
  addToCart,
  cartCount,
  maxQtyFor,
  changeQty,
  checkoutSignature,
  filterProducts,
  loyaltyOptions,
  previewOrder,
  previewTotals,
  promotionNames,
  removeItem,
  syncWithCatalog,
  type Cart,
} from "./cart";
import { addBuildToCart, builderCatalog, builderLines, canBuild, scoopStack, validateSelection, type Selection } from "./builder-core";
import { BuilderDialog } from "./builder-dialog";
import { loyaltyStatus } from "./actions";
import { CartPanel } from "./cart-panel";
import { CustomerDialog } from "./customer-dialog";
import { LoyaltyCard, LoyaltyRedeemDialog, type LoyaltyCardState } from "./loyalty-card";
import { PaymentDialog } from "./payment-dialog";
import { ProductGrid } from "./product-grid";
import type { CustomerView, LoyaltyResult } from "./types";

const ALL = "todas";

export function PosView({ catalog, role, dayFlavorId = null }: { catalog: PosCatalog; role: Role; dayFlavorId?: string | null }) {
  const router = useRouter();
  const [cart, setCart] = useState<Cart>([]);
  const [categoryId, setCategoryId] = useState(ALL);
  const [query, setQuery] = useState("");
  const [customer, setCustomer] = useState<CustomerView | null>(null);
  const [discount, setDiscount] = useState<ManualDiscountInput | null>(null);
  // Premio de fidelidad: producto de la línea que se lleva el helado gratis (null = sin canje).
  const [redeemId, setRedeemId] = useState<string | null>(null);
  const [redeemOpen, setRedeemOpen] = useState(false);
  // Estado de fidelidad del cliente elegido; `key` = cliente + versión, para no mostrar datos de otra consulta.
  const [loyaltyTick, setLoyaltyTick] = useState(0);
  const [loyaltyFetched, setLoyaltyFetched] = useState<{ key: string; result: LoyaltyResult } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  // Se incrementa al abrir el armador: lo monta de nuevo con una selección limpia.
  const [builderKey, setBuilderKey] = useState(0);
  const builderBtnRef = useRef<HTMLButtonElement>(null);
  const [announce, setAnnounce] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const searchRef = useRef<HTMLInputElement>(null);
  // Clave de idempotencia del cobro: una por "intento de cobro del carrito actual".
  const payKeyRef = useRef<{ sig: string; key: string } | null>(null);
  const [payKey, setPayKey] = useState("");

  const loyaltyOn = catalog.loyalty.enabled;
  const allProducts = useMemo(() => catalog.categories.flatMap((c) => c.products), [catalog]);
  // Tipo de categoría y foto por producto: eligen la ilustración y la miniatura del pedido.
  const kindById = useMemo(
    () => new Map(catalog.categories.flatMap((c) => c.products.map((p) => [p.id, c.kind] as const))),
    [catalog],
  );
  const productById = useMemo(() => new Map(allProducts.map((p) => [p.id, p])), [allProducts]);
  const builder = useMemo(() => builderCatalog(catalog.categories), [catalog]);
  const [bump, setBump] = useState(0);
  const { listRef: chipsRef, indRef: chipInd } = useSlidingIndicator<HTMLDivElement>(categoryId);

  // El catálogo cambia tras vender o refrescar: se reajustan topes y se avisa si se recortó algo.
  const [seenCatalog, setSeenCatalog] = useState(catalog);
  if (seenCatalog !== catalog) {
    setSeenCatalog(catalog);
    const synced = syncWithCatalog(cart, allProducts);
    if (JSON.stringify(synced) !== JSON.stringify(cart)) {
      setCart(synced);
      setNotice("El stock cambió: se ajustaron las cantidades del pedido.");
    }
  }

  // Reloj para la vigencia de promociones en la vista previa.
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Consulta el progreso de fidelidad al elegir cliente (y tras cada cambio de cliente o venta).
  useEffect(() => {
    if (!customer || !loyaltyOn) return;
    let alive = true;
    const key = `${customer.id}:${loyaltyTick}`;
    loyaltyStatus(customer.id)
      .then((result) => alive && setLoyaltyFetched({ key, result }))
      .catch(() => alive && setLoyaltyFetched({ key, result: { ok: false, message: "No se pudo consultar los puntos. Revise la conexión." } }));
    return () => {
      alive = false;
    };
  }, [customer, loyaltyOn, loyaltyTick]);

  // Atajo: "/" o Ctrl+K enfocan la búsqueda.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      const typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
      if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Tope del cajero (null = administrador, sin tope). El servidor lo valida de nuevo al cobrar.
  const capBps = role === "admin" ? null : catalog.discountMaxBps;
  const discountCapLabel = capBps === null ? null : `máx. ${formatBps(capBps)}`;
  // El canje solo vale si hay cliente identificado, el programa está activo y la línea sigue en el pedido.
  const redeemInput: LoyaltyRewardInput | null =
    loyaltyOn && customer !== null && redeemId !== null && cart.some((i) => i.productId === redeemId)
      ? { productId: redeemId, capCents: catalog.loyalty.capCents }
      : null;
  const { totals, error: discountError, loyaltyError } = useMemo(
    () => previewOrder(cart, catalog.promotions, catalog.ivaBps, nowMs, discount, capBps, redeemInput),
    // redeemInput se recrea en cada render: se listan sus campos estables.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cart, catalog.promotions, catalog.ivaBps, nowMs, discount, capBps, redeemInput?.productId, redeemInput?.capCents],
  );
  /** Misma validación que el servidor sobre el pedido actual (base tras promociones y premio, y tope). */
  function validateDiscount(d: ManualDiscountInput): string | null {
    const plain = previewTotals(cart, catalog.promotions, catalog.ivaBps, nowMs, null, redeemInput);
    if (!plain) return "Agregue productos al pedido antes de aplicar un descuento.";
    const promoted = plain.subtotalCents - plain.promoDiscountCents - plain.loyaltyDiscountCents;
    try {
      resolveManualDiscount(d, promoted);
      if (capBps !== null) assertWithinCashierCap(d, promoted, capBps);
      return null;
    } catch (e) {
      return e instanceof DomainError ? e.message : "Descuento inválido.";
    }
  }
  const promoNames = useMemo(
    () => (totals ? promotionNames(totals, catalog.promotions) : new Map<string, string>()),
    [totals, catalog.promotions],
  );
  // Premio realmente aplicado (si el cálculo lo descartó, no hay chip).
  const appliedReward =
    redeemInput && totals && totals.loyaltyDiscountCents > 0
      ? { name: totals.lines.find((l) => l.productId === redeemInput.productId)?.name ?? "Helado", cents: totals.loyaltyDiscountCents }
      : null;
  const redeemOptions = useMemo(
    () => loyaltyOptions(cart, (id) => kindById.get(id), catalog.promotions, catalog.ivaBps, nowMs, catalog.loyalty.capCents),
    [cart, kindById, catalog.promotions, catalog.ivaBps, nowMs, catalog.loyalty.capCents],
  );
  const loyaltyKey = customer ? `${customer.id}:${loyaltyTick}` : null;
  const loyaltyState: LoyaltyCardState =
    loyaltyFetched && loyaltyFetched.key === loyaltyKey
      ? loyaltyFetched.result.ok
        ? { kind: "ok", status: loyaltyFetched.result.status }
        : { kind: "error", message: loyaltyFetched.result.message }
      : { kind: "loading" };
  const qtyInCart = useMemo(() => new Map(cart.map((i) => [i.productId, i.qty])), [cart]);
  // "Helado del día": solo si el sabor sigue activo en el catálogo (si no, no se muestra nada).
  const dayFlavor = dayFlavorId ? (productById.get(dayFlavorId) ?? null) : null;
  const count = cartCount(cart);

  const visible = useMemo(() => {
    const pool = categoryId === ALL ? allProducts : (catalog.categories.find((c) => c.id === categoryId)?.products ?? []);
    return filterProducts(pool, query);
  }, [allProducts, catalog.categories, categoryId, query]);

  function add(p: PosProduct, from?: HTMLElement) {
    setNotice(null);
    setCart((c) => addToCart(c, p));
    setAnnounce(`${p.name} agregado al pedido`);
    // La "bola" vuela hasta el pedido visible (panel lateral o barra inferior) y el contador rebota.
    const target = [...document.querySelectorAll<HTMLElement>("[data-cart-target]")].find((el) => el.offsetParent !== null);
    if (from && target) {
      const color = productVisual(p.name, kindById.get(p.id)).flavor.base;
      void flyTo(from, target, color, p.imageUrl).then(() => setBump((b) => b + 1));
    } else setBump((b) => b + 1);
  }

  /** Helado armado: una línea por componente (base, sabores y toppings); el stock baja por receta. */
  function addBuild(sel: Selection): string | null {
    const issue = validateSelection(sel, builder, cart);
    if (issue) return issue.message;
    setNotice(null);
    setCart(addBuildToCart(cart, sel, builder));
    const lines = builderLines(sel, builder);
    setAnnounce(`Helado agregado al pedido: ${lines.map((l) => (l.qty > 1 ? `${l.product.name} × ${l.qty}` : l.product.name)).join(", ")}`);
    setBuilderOpen(false);
    // La bola vuela al pedido cuando el diálogo ya salió de la capa superior.
    const first = scoopStack(sel)[0];
    const color = productVisual(productById.get(first)?.name ?? "", "sabor").flavor.base;
    const target = [...document.querySelectorAll<HTMLElement>("[data-cart-target]")].find((el) => el.offsetParent !== null);
    const from = builderBtnRef.current;
    if (from && target) {
      setTimeout(() => void flyTo(from, target, color).then(() => setBump((b) => b + 1)), 180);
    } else setBump((b) => b + 1);
    return null;
  }

  /** Cambiar de cliente reinicia el canje y vuelve a consultar sus puntos. */
  function selectCustomer(c: CustomerView | null) {
    setCustomer(c);
    setRedeemId(null);
    setLoyaltyTick((k) => k + 1);
  }

  function startNewOrder() {
    setCart([]);
    setCustomer(null);
    setDiscount(null);
    setRedeemId(null);
    setNotice(null);
    payKeyRef.current = null;
  }

  /** Reutiliza la clave mientras el carrito/cliente no cambien (reintentos); si cambian, genera otra. */
  function openPayment() {
    const sig = checkoutSignature(cart, customer?.id ?? null, discount, redeemInput?.productId ?? null);
    if (payKeyRef.current?.sig !== sig) payKeyRef.current = { sig, key: crypto.randomUUID() };
    setPayKey(payKeyRef.current.key);
    setSheetOpen(false);
    setPayOpen(true);
  }

  const cartPanel = (
    <CartPanel
      cart={cart}
      totals={totals}
      promoNames={promoNames}
      ivaBps={catalog.ivaBps}
      customer={customer}
      visualOf={(id) => ({ imageUrl: productById.get(id)?.imageUrl ?? null, kind: kindById.get(id) })}
      discount={discount}
      discountError={discountError}
      discountCapLabel={discountCapLabel}
      validateDiscount={validateDiscount}
      onApplyDiscount={setDiscount}
      onRemoveDiscount={() => setDiscount(null)}
      loyaltySlot={
        loyaltyOn ? (
          <div className="flex flex-col gap-2">
            <LoyaltyCard
              customer={customer}
              state={loyaltyState}
              every={catalog.loyalty.every}
              applied={appliedReward}
              canRedeem={redeemOptions.some((o) => o.rewardCents > 0)}
              onRedeem={() => setRedeemOpen(true)}
              onRemove={() => setRedeemId(null)}
              onIdentify={() => setCustomerOpen(true)}
            />
            {loyaltyError && (
              <p role="alert" className="text-sm font-semibold text-error">
                {loyaltyError}
              </p>
            )}
          </div>
        ) : null
      }
      onChangeCustomer={() => setCustomerOpen(true)}
      onDelta={(id, d) => setCart((c) => changeQty(c, id, d))}
      onRemove={(id) => setCart((c) => removeItem(c, id))}
      onClear={() => setClearOpen(true)}
      onPay={openPayment}
    />
  );

  return (
    <>
      <div className="flex flex-col gap-4 max-lg:pb-20 lg:flex-row lg:items-start">
        <section aria-labelledby="pos-titulo" className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 id="pos-titulo" className="font-display text-3xl font-semibold tracking-[-0.02em]">
              Punto de venta
            </h1>
            <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
            {canBuild(builder) && (
              <Button
                ref={builderBtnRef}
                variant="secondary"
                className="min-h-12 flex-1 rounded-pill border-primary-brand bg-brand-1-soft text-primary-text sm:flex-none"
                icon={<ConeIcon />}
                onClick={() => {
                  setBuilderKey((k) => k + 1);
                  setBuilderOpen(true);
                }}
              >
                Armar helado
              </Button>
            )}
            <div className="relative w-full min-w-0 sm:w-80">
              <label htmlFor="pos-buscar" className="sr-only">
                Buscar producto
              </label>
              <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                id="pos-buscar"
                ref={searchRef}
                type="search"
                autoComplete="off"
                placeholder="Buscar producto…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="min-h-12 w-full rounded-pill border border-line-strong bg-surface pl-11 pr-12 text-base text-ink shadow-1 placeholder:text-muted focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus"
              />
              <kbd aria-hidden className="pointer-events-none absolute [@media(hover:none)]:hidden right-3 top-1/2 -translate-y-1/2 rounded-md border border-line bg-surface-2 px-2 py-0.5 font-sans text-sm text-muted">
                /
              </kbd>
            </div>
            </div>
          </div>

          <div ref={chipsRef} role="tablist" aria-label="Categorías" className="relative -mx-1 flex gap-1.5 overflow-x-auto pb-2.5 pl-1 pr-10 [mask-image:linear-gradient(to_right,#000_calc(100%-2.5rem),transparent)] [scrollbar-width:none]">
            {[{ id: ALL, name: "Todas", kind: "", products: [] as PosProduct[] }, ...catalog.categories].map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={categoryId === c.id}
                data-active={categoryId === c.id}
                onClick={() => setCategoryId(c.id)}
                className={cn(
                  "press inline-flex min-h-12 shrink-0 items-center gap-2 rounded-pill border pl-1.5 pr-4 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
                  c.id === ALL && "pl-4",
                  categoryId === c.id
                    ? "border-primary-brand bg-brand-1-soft text-primary-text"
                    : "border-line bg-surface text-ink hover:border-line-strong hover:bg-surface-2",
                )}
              >
                {c.products[0] && (
                  <span className="rounded-full bg-surface">
                    <ProductVisual name={c.products[0].name} categoryKind={c.kind} className="size-9" />
                  </span>
                )}
                {c.name}
              </button>
            ))}
            <span
              ref={chipInd}
              aria-hidden
              className="vp-indicator pointer-events-none absolute bottom-0 left-0 h-1 origin-left rounded-pill bg-brand-1 opacity-0"
              style={{ width: INDICATOR_BASE }}
            />
          </div>

          {dayFlavor && (
            <DayFlavorCard
              product={dayFlavor}
              inCart={qtyInCart.get(dayFlavor.id) ?? 0}
              onAdd={(el) => add(dayFlavor, el)}
            />
          )}

          {notice && (
            <p role="status" className="rounded-md bg-warning-bg p-3 font-semibold text-warning">
              {notice}
            </p>
          )}

          {visible.length === 0 ? (
            <EmptyState
              title={allProducts.length === 0 ? "No hay productos activos" : "Sin resultados"}
              description={allProducts.length === 0 ? "Active productos en el catálogo para poder vender." : "Pruebe con otra búsqueda o categoría."}
              action={
                query || categoryId !== ALL ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setQuery("");
                      setCategoryId(ALL);
                    }}
                  >
                    Quitar filtros
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <ProductGrid products={visible} qtyInCart={qtyInCart} kindOf={(p) => kindById.get(p.id)} onAdd={add} featuredId={dayFlavor?.id ?? null} />
          )}
        </section>

        <aside
          aria-label="Pedido actual"
          className="hidden w-96 shrink-0 rounded-[1.75rem] border border-line bg-surface p-4 shadow-lift lg:sticky lg:top-4 lg:block lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto"
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-2xl font-semibold">Pedido</h2>
            <CartBadge count={count} bump={bump} />
          </div>
          {cartPanel}
        </aside>
      </div>

      {/* Celular/tablet vertical: barra inferior que abre el pedido como hoja. */}
      <div className="fixed inset-x-0 bottom-[calc(3.85rem+env(safe-area-inset-bottom))] z-30 pb-2 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] md:bottom-0 md:left-64 md:pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
        <Button size="lg" className="w-full justify-between rounded-pill pl-2 shadow-lift" onClick={() => setSheetOpen(true)}>
          <span className="flex items-center gap-3">
            <CartBadge count={count} bump={bump} inverted />
            Ver pedido
            <span className="sr-only">({count})</span>
          </span>
          <span className="font-display text-xl">
            <AnimatedNumber value={totals?.totalCents ?? 0} format={formatCents} />
          </span>
        </Button>
      </div>

      <div className="sr-only" role="status" aria-live="polite">
        {announce}
      </div>

      <Dialog
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Pedido"
        sheet
        className="max-h-[92dvh] max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none overflow-y-auto"
      >
        {sheetOpen && cartPanel}
      </Dialog>

      <BuilderDialog key={builderKey} open={builderOpen} onClose={() => setBuilderOpen(false)} catalog={builder} cart={cart} onAdd={addBuild} />

      <CustomerDialog open={customerOpen} onClose={() => setCustomerOpen(false)} onSelect={selectCustomer} />

      <LoyaltyRedeemDialog
        open={redeemOpen}
        onClose={() => setRedeemOpen(false)}
        options={redeemOptions}
        capCents={catalog.loyalty.capCents}
        onSelect={(id) => {
          setRedeemId(id);
          setRedeemOpen(false);
        }}
      />

      <PaymentDialog
        open={payOpen}
        onClose={() => setPayOpen(false)}
        cart={cart}
        totals={totals}
        discount={discount}
        loyaltyProductId={redeemInput?.productId ?? null}
        customer={customer}
        idempotencyKey={payKey}
        rejectLast4={catalog.rejectLast4}
        onSold={() => {
          startNewOrder();
          setAnnounce("Venta registrada");
        }}
        onStale={() => router.refresh()}
        onPrizeRejected={() => {
          // El servidor no dio el premio (p. ej. otra caja lo canjeó): se quita y se vuelve a consultar.
          setRedeemId(null);
          setLoyaltyTick((k) => k + 1);
        }}
      />

      <Dialog
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title="¿Vaciar el pedido?"
        description="Se quitarán todos los productos del pedido actual."
      >
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button
            variant="danger"
            size="lg"
            className="sm:flex-1"
            onClick={() => {
              setCart([]);
              setDiscount(null);
              setRedeemId(null);
              payKeyRef.current = null;
              setClearOpen(false);
              setSheetOpen(false);
            }}
          >
            Sí, vaciar
          </Button>
          <Button variant="secondary" size="lg" className="sm:flex-1" onClick={() => setClearOpen(false)}>
            Cancelar
          </Button>
        </div>
      </Dialog>
    </>
  );
}

/** Tarjeta fija del "Helado del día" (sabor activo más vendido en 7 días): agrega 1 bola de un toque. */
function DayFlavorCard({ product, inCart, onAdd }: { product: PosProduct; inCart: number; onAdd: (from: HTMLElement) => void }) {
  const atMax = inCart >= maxQtyFor(product);
  return (
    <div className="vp-rise flex items-center gap-3 rounded-[1.4rem] border-2 border-brand-3 bg-surface p-2 pr-2.5 shadow-1 sm:gap-4 sm:p-2.5">
      <span className="relative size-14 shrink-0 overflow-hidden rounded-full bg-brand-3-soft sm:size-16">
        <ProductVisual name={product.name} categoryKind="sabor" className="size-full" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="w-fit rounded-pill bg-accent px-2 py-0.5 text-xs font-bold uppercase tracking-[0.1em] text-on-accent">Helado del día</p>
        <p className="line-clamp-2 font-display text-lg font-bold leading-tight sm:text-xl">{product.name}</p>
        <p className="text-sm text-muted">
          <span className="font-bold text-primary-text" data-num>
            {formatCents(product.priceCents)}
          </span>{" "}
          / bola<span className="max-sm:hidden"> · el más pedido de la semana</span>
        </p>
      </div>
      <Button
        className="shrink-0 rounded-pill px-3.5 sm:px-5"
        disabled={atMax}
        onClick={(e) => onAdd(e.currentTarget)}
        icon={<PlusIcon width={20} height={20} />}
        aria-label={`Agregar 1 bola de ${product.name}, helado del día`}
      >
        Agregar
      </Button>
    </div>
  );
}

/** Contador del pedido: recibe la "bola" que vuela y rebota al llegar. */
function CartBadge({ count, bump, inverted = false }: { count: number; bump: number; inverted?: boolean }) {
  return (
    <span
      data-cart-target
      aria-hidden
      className={cn(
        "relative inline-flex size-11 items-center justify-center rounded-full",
        inverted ? "bg-on-primary/15 text-on-primary" : "bg-brand-1-soft text-primary-text",
      )}
    >
      <BagIcon />
      {count > 0 && (
        <span
          key={bump}
          className={cn(
            "vp-bump absolute -right-1 -top-1 inline-flex min-w-6 items-center justify-center rounded-pill px-1.5 font-display text-sm font-bold leading-6",
            inverted ? "bg-accent text-on-accent" : "bg-primary text-on-primary",
          )}
          data-num
        >
          {count}
        </span>
      )}
    </span>
  );
}
