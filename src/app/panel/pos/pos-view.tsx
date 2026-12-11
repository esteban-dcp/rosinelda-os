"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/feedback";
import { formatCents } from "@/components/ui/format";
import type { PosCatalog, PosProduct } from "@/lib/services/pos-catalog";
import {
  addToCart,
  cartCount,
  changeQty,
  checkoutSignature,
  filterProducts,
  previewTotals,
  promotionNames,
  removeItem,
  syncWithCatalog,
  type Cart,
} from "./cart";
import { CartPanel } from "./cart-panel";
import { CustomerDialog } from "./customer-dialog";
import { PaymentDialog } from "./payment-dialog";
import { ProductGrid } from "./product-grid";
import type { CustomerView } from "./types";

const ALL = "todas";

export function PosView({ catalog }: { catalog: PosCatalog }) {
  const router = useRouter();
  const [cart, setCart] = useState<Cart>([]);
  const [categoryId, setCategoryId] = useState(ALL);
  const [query, setQuery] = useState("");
  const [customer, setCustomer] = useState<CustomerView | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const searchRef = useRef<HTMLInputElement>(null);
  // Clave de idempotencia del cobro: una por "intento de cobro del carrito actual".
  const payKeyRef = useRef<{ sig: string; key: string } | null>(null);
  const [payKey, setPayKey] = useState("");

  const allProducts = useMemo(() => catalog.categories.flatMap((c) => c.products), [catalog]);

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

  const totals = useMemo(
    () => previewTotals(cart, catalog.promotions, catalog.ivaBps, nowMs),
    [cart, catalog.promotions, catalog.ivaBps, nowMs],
  );
  const promoNames = useMemo(
    () => (totals ? promotionNames(totals, catalog.promotions) : new Map<string, string>()),
    [totals, catalog.promotions],
  );
  const qtyInCart = useMemo(() => new Map(cart.map((i) => [i.productId, i.qty])), [cart]);
  const count = cartCount(cart);

  const visible = useMemo(() => {
    const pool = categoryId === ALL ? allProducts : (catalog.categories.find((c) => c.id === categoryId)?.products ?? []);
    return filterProducts(pool, query);
  }, [allProducts, catalog.categories, categoryId, query]);

  function add(p: PosProduct) {
    setNotice(null);
    setCart((c) => addToCart(c, p));
    setAnnounce(`${p.name} agregado al pedido`);
  }

  function startNewOrder() {
    setCart([]);
    setCustomer(null);
    setNotice(null);
    payKeyRef.current = null;
  }

  /** Reutiliza la clave mientras el carrito/cliente no cambien (reintentos); si cambian, genera otra. */
  function openPayment() {
    const sig = checkoutSignature(cart, customer?.id ?? null);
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
      onChangeCustomer={() => setCustomerOpen(true)}
      onDelta={(id, d) => setCart((c) => changeQty(c, id, d))}
      onRemove={(id) => setCart((c) => removeItem(c, id))}
      onClear={() => setClearOpen(true)}
      onPay={openPayment}
    />
  );

  return (
    <>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <section aria-labelledby="pos-titulo" className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 id="pos-titulo" className="text-2xl font-bold">
              Punto de venta
            </h1>
            <div className="relative w-full sm:w-80">
              <label htmlFor="pos-buscar" className="sr-only">
                Buscar producto
              </label>
              <input
                id="pos-buscar"
                ref={searchRef}
                type="search"
                autoComplete="off"
                placeholder="Buscar producto…  ( / )"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-muted focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus"
              />
            </div>
          </div>

          <div role="tablist" aria-label="Categorías" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {[{ id: ALL, name: "Todas" }, ...catalog.categories].map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={categoryId === c.id}
                onClick={() => setCategoryId(c.id)}
                className={cn(
                  "min-h-11 shrink-0 rounded-pill border px-4 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
                  categoryId === c.id
                    ? "border-primary bg-primary text-on-primary"
                    : "border-line-strong bg-surface text-ink hover:bg-surface-2",
                )}
              >
                {c.name}
              </button>
            ))}
          </div>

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
            <ProductGrid products={visible} qtyInCart={qtyInCart} onAdd={add} />
          )}
        </section>

        <aside
          aria-label="Pedido actual"
          className="hidden w-96 shrink-0 rounded-lg border border-line bg-surface p-4 shadow-1 lg:sticky lg:top-4 lg:block lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto"
        >
          <h2 className="mb-3 font-display text-xl font-bold">Pedido</h2>
          {cartPanel}
        </aside>
      </div>

      {/* Celular/tablet vertical: barra inferior que abre el pedido como hoja. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface p-3 shadow-3 lg:hidden">
        <Button size="lg" className="w-full justify-between" onClick={() => setSheetOpen(true)}>
          <span>Ver pedido ({count})</span>
          <span>{totals ? formatCents(totals.totalCents) : "$0,00"}</span>
        </Button>
      </div>

      <div className="sr-only" role="status" aria-live="polite">
        {announce}
      </div>

      <Dialog
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Pedido"
        className="max-h-[92dvh] max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none overflow-y-auto"
      >
        {sheetOpen && cartPanel}
      </Dialog>

      <CustomerDialog open={customerOpen} onClose={() => setCustomerOpen(false)} onSelect={setCustomer} />

      <PaymentDialog
        open={payOpen}
        onClose={() => setPayOpen(false)}
        cart={cart}
        totals={totals}
        customer={customer}
        idempotencyKey={payKey}
        rejectLast4={catalog.rejectLast4}
        onSold={() => {
          startNewOrder();
          setAnnounce("Venta registrada");
        }}
        onStale={() => router.refresh()}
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
