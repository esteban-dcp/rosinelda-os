// Uso: pnpm db:seed [--reset [--allow-remote]] [--backdate-days N] [--now-ms EPOCH]
//  --allow-remote     imprescindible para --reset si TURSO_DATABASE_URL no es file: (borra una BD remota).
//  --backdate-days N  fecha el "Stock inicial" N días atrás (por defecto 0 = ahora) para que el historial de
//                     inventario sea cronológico cuando luego se genera el historial demo de ventas (14 días).
//  --now-ms EPOCH     reloj de referencia (solo pruebas; por defecto Date.now()).
import "./env";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { hashPassword } from "../src/lib/auth/password";
import { client, db } from "../src/lib/db/client";
import { checkResetAllowed } from "../src/lib/db/reset-guard";
import {
  categories,
  counters,
  customers,
  invoices,
  loyaltyRedemptions,
  paymentAttempts,
  products,
  promotions,
  recipeItems,
  saleItems,
  sales,
  settings,
  stockMovements,
  supplies,
  users,
} from "../src/lib/db/schema";
import { initialStockAt } from "./backdate";

// Fotos subidas a Blob (scripts/upload-photos.ts); sin manifiesto, image_url queda en null.
function loadPhotoCards(): Record<string, string> {
  try {
    const m = JSON.parse(readFileSync("src/lib/data/photo-manifest.json", "utf8")) as {
      products?: Record<string, { card?: string }>;
    };
    return Object.fromEntries(
      Object.entries(m.products ?? {}).flatMap(([name, v]) => (v.card ? [[name, v.card]] : [])),
    );
  } catch {
    return {};
  }
}
const PHOTO_CARDS = loadPhotoCards();

// Contraseñas de demostración: ver docs/DEMO_CREDENTIALS.md
const ADMIN_PASSWORD = "Rosi-Admin-Paila#2026";
const CAJERO_PASSWORD = "Rosi-Caja-Paila#2026";

type CatKind = "sabor" | "cono" | "copa" | "topping" | "bebida" | "otro";
type Unit = "g" | "ml" | "u";
type Recipe = [supply: string, qty: number][];

const CATEGORIES: { name: string; kind: CatKind }[] = [
  { name: "Sabores", kind: "sabor" },
  { name: "Conos", kind: "cono" },
  { name: "Copas y postres", kind: "copa" },
  { name: "Toppings", kind: "topping" },
  { name: "Bebidas", kind: "bebida" },
  { name: "Desayunos y salados", kind: "otro" },
];

// [nombre, unidad, stock inicial, mínimo, costo por unidad base en milésimas de centavo]
const SUPPLIES: [string, Unit, number, number, number][] = [
  ["Leche", "ml", 40000, 5000, 100],
  ["Pulpa de guanábana", "g", 8000, 1500, 600],
  ["Mora", "g", 8000, 1500, 450],
  ["Maracuyá", "g", 6000, 1500, 500],
  ["Taxo", "g", 5000, 1000, 500],
  ["Coco rallado", "g", 4000, 800, 700],
  ["Chocolate", "g", 6000, 1000, 900],
  ["Vainilla", "ml", 2000, 300, 1500],
  ["Nueces", "g", 3000, 500, 2200],
  ["Azúcar", "g", 20000, 3000, 120],
  ["Crema de leche", "ml", 12000, 2000, 300],
  ["Conos", "u", 300, 50, 8000],
  ["Barquillos", "u", 200, 40, 6000],
  ["Vasos y copas", "u", 400, 80, 7000],
  ["Cucharas", "u", 500, 100, 1500],
  ["Café", "g", 300, 500, 1800], // bajo el mínimo: prueba la alerta
  ["Harina", "g", 10000, 2000, 150],
  ["Huevos", "u", 240, 60, 20000],
  ["Fresas", "g", 6000, 1200, 400],
  ["Duraznos", "g", 5000, 1000, 350],
  ["Bananas", "u", 120, 30, 12000],
  ["Palitos", "u", 200, 50, 2000], // se agota por ajuste: prueba "sin stock"
  ["Hielo", "g", 30000, 5000, 20],
  // Adicionales para cubrir todo el menú
  ["Naranjilla", "g", 5000, 1000, 400],
  ["Tomate de árbol", "g", 5000, 1000, 350],
  ["Grageas", "g", 2000, 300, 1200],
  ["Agua embotellada", "u", 150, 30, 25000],
];

// Una bola de helado de paila ≈ 90 g de masa: 40 ml leche + 10 g azúcar + ~40 g de pulpa/sabor.
const ball = (...flavor: Recipe): Recipe => [
  ["Leche", 40],
  ["Azúcar", 10],
  ...flavor,
];
const FLAVOR_RECIPES = {
  guanabana: ball(["Pulpa de guanábana", 40]),
  mora: ball(["Mora", 40]),
  taxo: ball(["Taxo", 40]),
  coco: ball(["Coco rallado", 30]),
  maracuya: ball(["Maracuyá", 40]),
  fresa: ball(["Fresas", 40]),
  chocolate: ball(["Chocolate", 25]),
  vainilla: ball(["Vainilla", 5], ["Crema de leche", 30]),
  nuez: ball(["Nueces", 20]),
  naranjilla: ball(["Naranjilla", 40]),
  tomate: ball(["Tomate de árbol", 40]),
};
const F = FLAVOR_RECIPES;
const CUP: Recipe = [
  ["Vasos y copas", 1],
  ["Cucharas", 1],
];

interface ProductSeed {
  category: string;
  name: string;
  description: string;
  price: number;
  recipe: Recipe;
}

const PRODUCTS: ProductSeed[] = [
  // Sabores de paila (precio por bola)
  { category: "Sabores", name: "Guanábana con mora", description: "Helado de paila de guanábana ribeteado con mora.", price: 150, recipe: [...F.guanabana, ["Mora", 15]] },
  { category: "Sabores", name: "Mora", description: "Helado de paila de mora andina.", price: 120, recipe: F.mora },
  { category: "Sabores", name: "Taxo", description: "Helado de paila de taxo, ácido y refrescante.", price: 120, recipe: F.taxo },
  { category: "Sabores", name: "Coco", description: "Helado de paila de coco rallado.", price: 120, recipe: F.coco },
  { category: "Sabores", name: "Maracuyá", description: "Helado de paila de maracuyá.", price: 120, recipe: F.maracuya },
  { category: "Sabores", name: "Fresa", description: "Helado de paila de fresa.", price: 120, recipe: F.fresa },
  { category: "Sabores", name: "Chocolate", description: "Helado de paila de chocolate.", price: 130, recipe: F.chocolate },
  { category: "Sabores", name: "Vainilla", description: "Helado de paila de vainilla.", price: 100, recipe: F.vainilla },
  { category: "Sabores", name: "Nuez", description: "Helado de paila de nuez.", price: 150, recipe: F.nuez },
  { category: "Sabores", name: "Naranjilla", description: "Helado de paila de naranjilla.", price: 120, recipe: F.naranjilla },
  { category: "Sabores", name: "Tomate de árbol", description: "Helado de paila de tomate de árbol.", price: 120, recipe: F.tomate },
  // Conos
  { category: "Conos", name: "Cono simple", description: "Cono crocante (sin bolas; elige tus sabores).", price: 50, recipe: [["Conos", 1]] },
  { category: "Conos", name: "Cono doble", description: "Cono reforzado doble (sin bolas; elige tus sabores).", price: 80, recipe: [["Conos", 2]] },
  { category: "Conos", name: "Barquillo", description: "Barquillo para helado (sin bolas; elige tus sabores).", price: 50, recipe: [["Barquillos", 1]] },
  // Toppings
  { category: "Toppings", name: "Sirope de chocolate", description: "Baño de sirope de chocolate.", price: 50, recipe: [["Chocolate", 20]] },
  { category: "Toppings", name: "Sirope de fresa", description: "Baño de sirope de fresa.", price: 50, recipe: [["Fresas", 25], ["Azúcar", 10]] },
  { category: "Toppings", name: "Grageas", description: "Grageas de colores.", price: 40, recipe: [["Grageas", 10]] },
  { category: "Toppings", name: "Nueces", description: "Nueces picadas.", price: 70, recipe: [["Nueces", 10]] },
  { category: "Toppings", name: "Crema chantilly", description: "Crema chantilly batida al momento.", price: 60, recipe: [["Crema de leche", 30], ["Azúcar", 5]] },
  { category: "Toppings", name: "Frutas picadas", description: "Frutas frescas picadas.", price: 80, recipe: [["Duraznos", 30], ["Fresas", 20]] },
  // Copas y postres
  { category: "Copas y postres", name: "Copa Rosinelda", description: "La copa de la casa: guanábana con mora, mora y vainilla, con crema, chocolate y nueces.", price: 450, recipe: [...CUP, ...F.guanabana, ["Mora", 15], ...F.mora, ...F.vainilla, ["Crema de leche", 40], ["Chocolate", 20], ["Nueces", 10], ["Fresas", 30]] },
  { category: "Copas y postres", name: "Copa Tropical", description: "Maracuyá, coco y taxo con frutas y crema.", price: 400, recipe: [...CUP, ...F.maracuya, ...F.coco, ...F.taxo, ["Crema de leche", 30], ["Duraznos", 40]] },
  { category: "Copas y postres", name: "Copa Amor", description: "Helado de fresa y vainilla con crema, sirope y grageas.", price: 400, recipe: [...CUP, ...F.fresa, ...F.vainilla, ["Crema de leche", 40], ["Chocolate", 15], ["Grageas", 5]] },
  { category: "Copas y postres", name: "Copa Mix", description: "Cuatro bolas a elección con toppings.", price: 500, recipe: [...CUP, ...F.mora, ...F.vainilla, ...F.chocolate, ...F.fresa, ["Crema de leche", 30], ["Nueces", 10], ["Grageas", 5]] },
  { category: "Copas y postres", name: "Copa Payaso", description: "Dos bolas de vainilla con sombrero de cono y grageas; para los pequeños.", price: 300, recipe: [...CUP, ...F.vainilla, ["Conos", 1], ["Grageas", 10], ["Chocolate", 10]] },
  { category: "Copas y postres", name: "Banana Split", description: "Banana con tres bolas, crema, chocolate y nueces.", price: 450, recipe: [...CUP, ["Bananas", 1], ...F.vainilla, ...F.chocolate, ...F.fresa, ["Crema de leche", 30], ["Chocolate", 20], ["Nueces", 10]] },
  { category: "Copas y postres", name: "Fresas con crema", description: "Fresas frescas con crema de leche.", price: 300, recipe: [...CUP, ["Fresas", 150], ["Crema de leche", 80], ["Azúcar", 15]] },
  { category: "Copas y postres", name: "Duraznos con crema", description: "Duraznos en almíbar con crema de leche.", price: 300, recipe: [...CUP, ["Duraznos", 150], ["Crema de leche", 80], ["Azúcar", 15]] },
  { category: "Copas y postres", name: "Ensalada de frutas", description: "Fresas, duraznos y banana con una bola de vainilla.", price: 350, recipe: [...CUP, ["Fresas", 60], ["Duraznos", 60], ["Bananas", 1], ...F.vainilla, ["Crema de leche", 30]] },
  { category: "Copas y postres", name: "Copa Frisky", description: "Tres bolas con coco y chocolate, la copa más refrescante.", price: 450, recipe: [...CUP, ...F.coco, ...F.chocolate, ...F.maracuya, ["Crema de leche", 30], ["Chocolate", 15]] },
  { category: "Copas y postres", name: "Helados de palo", description: "Helado de fruta en palito.", price: 100, recipe: [["Palitos", 1], ["Leche", 60], ["Azúcar", 10], ["Mora", 40]] },
  { category: "Copas y postres", name: "Afogato", description: "Dos bolas de vainilla bañadas con café caliente.", price: 350, recipe: [...CUP, ...F.vainilla, ...F.vainilla, ["Café", 15]] },
  // Bebidas
  { category: "Bebidas", name: "Café", description: "Café recién preparado.", price: 120, recipe: [["Vasos y copas", 1], ["Café", 12], ["Azúcar", 5]] },
  { category: "Bebidas", name: "Mocaccino", description: "Café con leche y chocolate.", price: 250, recipe: [["Vasos y copas", 1], ["Café", 12], ["Leche", 150], ["Chocolate", 15]] },
  { category: "Bebidas", name: "Late frío", description: "Café con leche frío sobre hielo.", price: 280, recipe: [["Vasos y copas", 1], ["Café", 12], ["Leche", 200], ["Hielo", 100], ["Azúcar", 8]] },
  { category: "Bebidas", name: "Granizado natural", description: "Granizado de fruta natural.", price: 250, recipe: [["Vasos y copas", 1], ["Mora", 80], ["Hielo", 200], ["Azúcar", 15]] },
  { category: "Bebidas", name: "Granizados de sabores", description: "Granizado de sabores a elección.", price: 200, recipe: [["Vasos y copas", 1], ["Naranjilla", 60], ["Hielo", 250], ["Azúcar", 25]] },
  { category: "Bebidas", name: "Frozen de sabores", description: "Frozen cremoso de sabores.", price: 250, recipe: [["Vasos y copas", 1], ["Leche", 100], ["Hielo", 150], ["Azúcar", 15], ["Vainilla", 5]] },
  { category: "Bebidas", name: "Jugo natural", description: "Jugo de fruta natural.", price: 200, recipe: [["Vasos y copas", 1], ["Naranjilla", 100], ["Azúcar", 10], ["Hielo", 50]] },
  { category: "Bebidas", name: "Batido", description: "Batido de fresa con leche.", price: 280, recipe: [["Vasos y copas", 1], ["Leche", 200], ["Fresas", 80], ["Azúcar", 10]] },
  { category: "Bebidas", name: "Agua", description: "Agua embotellada.", price: 80, recipe: [["Agua embotellada", 1]] },
  // Desayunos y salados
  { category: "Desayunos y salados", name: "Sánduches", description: "Sánduche caliente de la casa.", price: 350, recipe: [["Harina", 100], ["Huevos", 1], ["Leche", 20]] },
  { category: "Desayunos y salados", name: "Crepes", description: "Crepes con fresas y chocolate.", price: 400, recipe: [["Harina", 60], ["Huevos", 1], ["Leche", 120], ["Azúcar", 10], ["Chocolate", 15], ["Fresas", 30]] },
  { category: "Desayunos y salados", name: "Waffles", description: "Waffles con crema y fresas.", price: 450, recipe: [["Harina", 80], ["Huevos", 1], ["Leche", 100], ["Azúcar", 15], ["Crema de leche", 30], ["Fresas", 30]] },
  { category: "Desayunos y salados", name: "Desayuno", description: "Desayuno completo: huevos, pan y café con leche.", price: 450, recipe: [["Harina", 60], ["Huevos", 2], ["Leche", 200], ["Café", 10]] },
];

const SETTINGS: Record<string, string> = {
  iva_bps: "1500",
  discount_max_bps: "1000",
  reorder_cover_days: "7", // días de cobertura de la sugerencia de reposición
  // Programa de puntos: cada N compras de un cliente identificado, un helado gratis (tope del premio en centavos).
  loyalty_enabled: "1",
  loyalty_every: "10",
  loyalty_reward_cap_cents: "450",
  business_name: "Rosinelda Heladería · Frutería · Cafetería",
  // Datos ficticios del emisor para los comprobantes de demostración (no públicos).
  business_ruc: "1790000000001",
  business_legal_name: "Rosinelda Heladería S.A. (demostración)",
  address: "Bartolomé García 345 y Av. Teodoro Gómez de la Torre, Ibarra",
  phone: "(06) 264-0108",
  email: "artisanrosinelda@gmail.com",
  instagram: "rosinelda_ec",
  facebook: "rosineldaec",
  hours: "L–D 9:00–19:00",
  card_reject_last4: "0000",
  invoice_establishment: "001",
  invoice_point: "001",
  since: "1988",
};

async function reset() {
  // Una sola transacción: si algo falla, la BD no queda a medias. Orden inverso de dependencias de FK.
  await db.transaction(async (tx) => {
    await tx.delete(paymentAttempts);
    await tx.delete(invoices);
    await tx.delete(stockMovements);
    await tx.delete(saleItems);
    await tx.delete(loyaltyRedemptions);
    await tx.delete(sales);
    await tx.delete(recipeItems);
    await tx.delete(promotions);
    await tx.delete(products);
    await tx.delete(categories);
    await tx.delete(supplies);
    await tx.delete(customers);
    await tx.delete(users);
    await tx.delete(settings);
    await tx.delete(counters);
  });
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const backdateDays = arg("--backdate-days") === undefined ? 0 : Number(arg("--backdate-days"));
  if (!Number.isInteger(backdateDays) || backdateDays < 0 || backdateDays > 365) {
    console.error("--backdate-days debe ser un entero entre 0 y 365.");
    process.exit(1);
  }
  const nowMs = arg("--now-ms") === undefined ? Date.now() : Number(arg("--now-ms"));
  if (!Number.isSafeInteger(nowMs)) {
    console.error("--now-ms debe ser un entero (epoch en ms).");
    process.exit(1);
  }
  const stockAt = initialStockAt(nowMs, backdateDays);

  if (process.argv.includes("--reset")) {
    const guard = checkResetAllowed(process.env.TURSO_DATABASE_URL, process.argv.includes("--allow-remote"));
    if (!guard.ok) {
      console.error(guard.message);
      process.exit(1);
    }
    await reset();
    console.log("Datos anteriores borrados.");
  } else {
    const existing = await db.select({ id: users.id }).from(users).limit(1);
    if (existing.length > 0) {
      console.error("La base ya tiene datos. Usa `pnpm db:seed --reset` para repoblar.");
      process.exit(1);
    }
  }

  const [adminHash, cajeroHash] = await Promise.all([
    hashPassword(ADMIN_PASSWORD),
    hashPassword(CAJERO_PASSWORD),
  ]);

  const userRows = await db
    .insert(users)
    .values([
      { email: "admin@rosinelda.test", name: "Administrador Rosinelda", passwordHash: adminHash, role: "admin" },
      { email: "cajero@rosinelda.test", name: "Cajero Demo", passwordHash: cajeroHash, role: "cajero" },
    ])
    .returning();
  const admin = userRows.find((u) => u.role === "admin")!;

  await db.insert(settings).values(Object.entries(SETTINGS).map(([key, value]) => ({ key, value })));
  await db.insert(counters).values({ name: "invoice", value: 0 });

  const catRows = await db
    .insert(categories)
    .values(CATEGORIES.map((c, i) => ({ ...c, sort: i })))
    .returning();
  const catId = new Map(catRows.map((c) => [c.name, c.id]));

  const sortByCat = new Map<string, number>();
  const prodRows = await db
    .insert(products)
    .values(
      PRODUCTS.map((p) => {
        const sort = sortByCat.get(p.category) ?? 0;
        sortByCat.set(p.category, sort + 1);
        return {
          categoryId: catId.get(p.category)!,
          name: p.name,
          description: p.description,
          priceCents: p.price,
          imageUrl: PHOTO_CARDS[p.name] ?? null,
          sort,
        };
      }),
    )
    .returning();
  const prodId = new Map(prodRows.map((p) => [p.name, p.id]));

  const supRows = await db
    .insert(supplies)
    .values(
      SUPPLIES.map(([name, unit, stock, min, cost]) => ({
        name,
        unit,
        stockQty: stock,
        minQty: min,
        costPerUnitMilliCents: cost,
      })),
    )
    .returning();
  const supId = new Map(supRows.map((s) => [s.name, s.id]));

  // Recetas: se suman cantidades si un insumo aparece varias veces (PK compuesta).
  const recipeRows: { productId: string; supplyId: string; qty: number }[] = [];
  for (const p of PRODUCTS) {
    const merged = new Map<string, number>();
    for (const [supply, qty] of p.recipe) {
      if (!supId.has(supply)) throw new Error(`Insumo desconocido en receta de ${p.name}: ${supply}`);
      merged.set(supply, (merged.get(supply) ?? 0) + qty);
    }
    for (const [supply, qty] of merged) {
      recipeRows.push({ productId: prodId.get(p.name)!, supplyId: supId.get(supply)!, qty });
    }
  }
  await db.insert(recipeItems).values(recipeRows);

  // Historial inicial: un ingreso por insumo (el stock actual = suma de movimientos).
  const movements = SUPPLIES.map(([name, , stock]) => ({
    supplyId: supId.get(name)!,
    type: "ingreso" as const,
    qty: stock,
    refType: "seed",
    userId: admin.id,
    note: "Stock inicial",
    createdAt: stockAt,
  }));
  await db.insert(stockMovements).values(movements);

  // Palitos: se agota por conteo físico (stock 0) para probar "sin stock".
  const palitos = SUPPLIES.find(([n]) => n === "Palitos")!;
  await db.insert(stockMovements).values({
    supplyId: supId.get("Palitos")!,
    type: "ajuste",
    qty: -palitos[2],
    refType: "seed",
    userId: admin.id,
    note: "Conteo físico: sin palitos",
    createdAt: stockAt + 1000,
  });
  // (stock_qty de Palitos debe ser 0 para que coincida con el ledger)
  await db.update(supplies).set({ stockQty: 0 }).where(eq(supplies.id, supId.get("Palitos")!));

  await db.insert(promotions).values([
    {
      name: "Martes de conos",
      description: "20 % de descuento en todos los conos.",
      kind: "percent",
      value: 20,
      scope: "category",
      categoryId: catId.get("Conos")!,
      active: true,
      showOnSite: true,
    },
    {
      name: "Copa Amor -0,50",
      description: "USD 0,50 menos en la Copa Amor.",
      kind: "fixed",
      value: 50,
      scope: "product",
      productId: prodId.get("Copa Amor")!,
      active: true,
      showOnSite: true,
    },
    {
      name: "Feriado: 15 % en todo",
      description: "Promoción de ejemplo desactivada.",
      kind: "percent",
      value: 15,
      scope: "all",
      active: false,
      showOnSite: false,
    },
  ]);

  await db.insert(customers).values([
    { docType: "ruc", docNumber: "9999999999999", name: "Consumidor final" },
    { docType: "cedula", docNumber: "1000000001", name: "Cliente de Prueba Uno (ficticio)", email: "cliente1@rosinelda.test", phone: "0990000001" },
    { docType: "ruc", docNumber: "1000000002001", name: "Empresa de Prueba S.A. (ficticia)", email: "empresa@rosinelda.test", phone: "0990000002" },
  ]);

  console.log(
    `Seed listo: ${userRows.length} usuarios, ${catRows.length} categorías, ${prodRows.length} productos, ` +
      `${supRows.length} insumos, ${recipeRows.length} ítems de receta.` +
      (backdateDays > 0 ? ` Stock inicial fechado ${backdateDays} días atrás.` : ""),
  );
  client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
