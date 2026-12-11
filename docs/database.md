# Base de datos

Motor: **libSQL** (SQLite compatible). Local: `file:./local.db`; producción: **Turso** (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`). Esquema con Drizzle ORM (`src/lib/db/schema.ts`), migraciones en `./drizzle`.

```bash
pnpm db:generate   # genera la migración SQL desde el esquema
pnpm db:migrate    # aplica ./drizzle
pnpm db:seed       # datos de demostración (--reset borra y repuebla)
pnpm db:verify     # comprueba las invariantes de la BD (solo lectura; código 1 si falla)
```

## Diagrama

```mermaid
erDiagram
  users ||--o{ sales : "cajero"
  users ||--o{ sales : "descuento manual (manual_discount_by)"
  users ||--o{ payment_attempts : "cajero"
  users ||--o{ stock_movements : "registra"
  users ||--o{ invoices : "anula (voided_by)"
  customers ||--o{ sales : "compra"
  customers ||--o{ invoices : "factura a"
  customers ||--o{ loyalty_redemptions : "canjea"
  sales ||--o| loyalty_redemptions : "venta del canje"
  products ||--o{ loyalty_redemptions : "helado regalado"
  categories ||--o{ products : "agrupa"
  categories ||--o{ promotions : "aplica a"
  products ||--o{ promotions : "aplica a"
  products ||--o{ recipe_items : "receta"
  supplies ||--o{ recipe_items : "se consume"
  supplies ||--o{ stock_movements : "ledger"
  sales ||--|{ sale_items : "detalle"
  products ||--o{ sale_items : "vendido como"
  promotions ||--o{ sale_items : "descuento"
  sales ||--o{ payment_attempts : "pagos"
  sales ||--o| invoices : "factura"

  users {
    text id PK
    text email UK
    text name
    text password_hash
    text role
    int active
    int created_at
  }
  categories {
    text id PK
    text name UK
    text kind
    int sort
    int created_at
  }
  products {
    text id PK
    text category_id FK
    text name
    text description
    int price_cents
    text image_url
    int active
    int sort
    int created_at
  }
  promotions {
    text id PK
    text name
    text description
    text kind
    int value
    text scope
    text product_id FK
    text category_id FK
    int starts_at
    int ends_at
    int active
    int show_on_site
    text image_url
    int created_at
  }
  supplies {
    text id PK
    text name UK
    text unit
    int stock_qty
    int min_qty
    int cost_per_unit_milli_cents
    int created_at
  }
  recipe_items {
    text product_id PK, FK
    text supply_id PK, FK
    int qty
  }
  stock_movements {
    text id PK
    text supply_id FK
    text type
    int qty
    text ref_type
    text ref_id
    text user_id FK
    text note
    int created_at
  }
  customers {
    text id PK
    text doc_type
    text doc_number
    text name
    text email
    text phone
    int created_at
  }
  sales {
    text id PK
    text cashier_id FK
    text customer_id FK
    text status
    int subtotal_cents
    int discount_cents
    int tax_cents
    int total_cents
    int iva_bps
    text idempotency_key UK "nullable"
    int manual_discount_cents "default 0, CHECK >= 0"
    int manual_discount_bps "nullable, CHECK 0..10000"
    text manual_discount_reason "nullable"
    text manual_discount_by FK "nullable"
    text fulfillment_status "en_preparacion|lista|entregada, default entregada, CHECK"
    int fulfillment_updated_at "nullable, epoch ms"
    int created_at
  }
  sale_items {
    text id PK
    text sale_id FK
    text product_id FK
    text name
    int unit_price_cents
    int qty
    int discount_cents
    int line_total_cents
    text promotion_id FK
    int created_at
  }
  payment_attempts {
    text id PK
    text sale_id FK "nullable"
    text cashier_id FK
    text method
    text status
    int amount_cents
    int cash_received_cents
    int change_cents
    text reference
    text reason
    int created_at
  }
  invoices {
    text id PK
    text sale_id FK, UK
    int number UK
    text number_label UK
    text customer_id FK
    text status
    text void_reason
    int voided_at
    text voided_by FK
    int created_at
  }
  loyalty_redemptions {
    text id PK
    text customer_id FK
    text sale_id FK, UK
    text product_id FK
    int discount_cents "CHECK >= 0"
    int created_at
  }
  counters {
    text name PK
    int value
  }
  settings {
    text key PK
    text value
  }
```

### `sales` (descuentos)

| Columna | Significado |
|---|---|
| `subtotal_cents` | Suma de líneas sin descuentos (precios sin IVA). |
| `discount_cents` | Descuento TOTAL = promociones + premio de fidelidad + descuento manual. Igual a la suma de `sale_items.discount_cents`. |
| `manual_discount_cents` | Parte manual del descuento (0 = sin descuento manual). `CHECK >= 0`. El resto (`discount_cents - manual_discount_cents`) son promociones. |
| `manual_discount_bps` | Puntos básicos pedidos (1000 = 10 %); `NULL` si fue monto fijo o no hay descuento manual. `CHECK` entre 0 y 10000. |
| `manual_discount_reason` | Motivo obligatorio (3 a 120 caracteres); `NULL` sin descuento manual. |
| `manual_discount_by` | Usuario que lo aplicó (FK a `users`); `NULL` sin descuento manual. |
| `tax_cents`, `total_cents` | IVA (una sola vez, half-up) sobre `subtotal - discount_cents` y total. |

Invariantes: `subtotal_cents - discount_cents = base`, `base + tax_cents = total_cents` y `suma(sale_items.line_total_cents) = base`. Las columnas `manual_discount_*` se añadieron en la migración `0002` con `ALTER TABLE ... ADD COLUMN` (aditiva; las ventas anteriores quedan en 0/`NULL`). Los `CHECK` son de columna.

### `sales` (cocina)

| Columna | Significado |
|---|---|
| `fulfillment_status` | Estado de preparación: `en_preparacion` -> `lista` -> `entregada`. `NOT NULL`, por defecto `entregada`, con `CHECK (... IN ('en_preparacion','lista','entregada'))`. `createSale` crea las ventas nuevas en `en_preparacion`. |
| `fulfillment_updated_at` | Epoch ms del último cambio de estado; `NULL` si nunca cambió. |

Índice `sales_fulfillment_idx (fulfillment_status, created_at)` para el tablero. Las columnas se añadieron en la migración `0003` con `ALTER TABLE ... ADD COLUMN` (aditiva): las ventas anteriores quedan `entregada` y no aparecen como pendientes. El estado solo avanza un paso (`advanceFulfillment`); las ventas anuladas no se muestran en cocina y conservan su estado. Ver ADR-003 en [decisiones.md](decisiones.md).

### `loyalty_redemptions` (programa de puntos)

Un canje de "cada N compras, un helado gratis" (migración `0004`, solo `CREATE TABLE/INDEX`). El **contador no se guarda**: se deriva por consulta, así nunca puede desincronizarse.

| Columna | Significado |
|---|---|
| `id` | UUID. |
| `customer_id` | FK a `customers`; solo clientes identificados (nunca "Consumidor final"). Índice `loyalty_redemptions_customer_idx`. |
| `sale_id` | FK a `sales`, `UNIQUE`: una venta canjea como máximo un premio. |
| `product_id` | FK a `products`: el producto de la línea cuya unidad se regaló (categoría `copa`, `cono` o `sabor`). |
| `discount_cents` | Valor del premio = `min(neto unitario tras promoción, tope)`. `CHECK >= 0`. Ya está incluido en `sale_items.discount_cents` de esa línea y en `sales.discount_cents`. |
| `created_at` | Epoch ms. |

Derivados (por cliente): `compras` = ventas `completada`; `ganados` = `floor(compras / loyalty_every)`; `canjes activos` = canjes cuya venta sigue `completada`; `disponibles` = `max(0, ganados - activos)`. Las ventas anuladas no cuentan como compra y **liberan** su canje.

Invariantes (regla `loyalty-redemptions` de `pnpm db:verify`): (a) todo canje apunta a una venta existente del mismo cliente; (b) `discount_cents` <= tope vigente y <= el descuento de su línea; (c) un cliente no tiene más canjes activos que premios posibles (cota con todas sus ventas, incluidas las anuladas, que admite el caso documentado sin clawback). (b) y (c) comparan con `loyalty_reward_cap_cents` / `loyalty_every` **vigentes**: si se cambian después de canjear, pueden avisar sin que haya corrupción. Además, `sale_items.discount_cents` sigue sumando `sales.discount_cents` y la base + IVA = total, con o sin premio.

Ajustes: `loyalty_enabled` (`1`/`0`, por defecto `1`), `loyalty_every` (2 a 50, por defecto 10) y `loyalty_reward_cap_cents` (centavos, por defecto 450; en el formulario se edita en dólares). Ver ADR-004 en [decisiones.md](decisiones.md).

`counters` y `settings` no tienen relaciones: son tablas de clave-valor (el secuencial de factura y la configuración del negocio, incluida la tasa de IVA y `discount_max_bps`, el tope de descuento manual del cajero).

## Decisiones de diseño

**Dinero en centavos enteros.** Todo importe (`price_cents`, `total_cents`, `change_cents`, descuentos fijos de promociones) es un `INTEGER` en centavos de dólar. No hay floats en ninguna parte, de modo que sumas, descuentos e IVA no acumulan errores de redondeo. Las tasas también son enteras: el IVA se guarda en puntos básicos (`iva_bps = 1500` equivale a 15 %) y los porcentajes de promoción son enteros de 1 a 100. Los `CHECK` de la base impiden importes negativos.

**Cantidades enteras en unidad base.** Los insumos se miden siempre en su unidad mínima (`g`, `ml` o `u`) y las recetas (`recipe_items.qty`) son enteros mayores que cero. Así una bola de helado consume, por ejemplo, 40 ml de leche y 40 g de pulpa, sin fracciones de kilo ni de litro. El costo de cada insumo se guarda por unidad base en milésimas de centavo (`cost_per_unit_milli_cents`), también entero.

**Stock sin deuda y ledger de movimientos.** `supplies.stock_qty` tiene `CHECK (stock_qty >= 0)`: la propia base rechaza cualquier operación que lo deje negativo, por lo que no se puede vender sin existencias. Cada cambio de stock se registra en `stock_movements` con signo (`ingreso` y `anulacion` suman, `venta` resta, `ajuste` es ±) y con referencia a su origen (`ref_type`/`ref_id`). Anular una factura no borra nada: inserta movimientos `anulacion` que devuelven las cantidades, y la suma del ledger siempre coincide con `stock_qty`.

**Snapshot en `sale_items` y `sales`.** Cada línea guarda el nombre y el precio unitario vigentes al vender, y la venta guarda la tasa de IVA aplicada (`iva_bps`). Cambiar después el precio, renombrar un producto o modificar el IVA no altera el historial ni las facturas ya emitidas.

**Intentos de pago (`payment_attempts`).** Cada intento de cobro, aprobado o rechazado, queda registrado con método, monto, referencia (últimos 4 de la tarjeta o número de transferencia) y motivo. `sale_id` es nulo mientras no exista venta, es decir, en los intentos rechazados: un rechazo nunca cierra ni crea la venta, y el cajero puede reintentar con otro método dejando la traza de todos los intentos.

**Numeración de facturas con `counters`.** El número de factura sale de la fila `counters('invoice')`, incrementada de forma atómica dentro de la misma transacción que crea la factura. `invoices.number`, `invoices.number_label` (formato `001-001-000000123`, con establecimiento y punto tomados de `settings`) y `invoices.sale_id` son `UNIQUE`, así que la base garantiza una factura por venta y números sin repetirse; una factura anulada conserva su número y cambia solo de estado.

**Idempotencia del cobro (`sales.idempotency_key`).** El POS genera un UUID por intento de cobro y `createSale` lo guarda en `sales.idempotency_key`, con índice `UNIQUE` (los `NULL` de ventas sin clave no chocan). Un reintento con la misma clave (p. ej. tras perder la respuesta por la red) devuelve la venta y la factura originales sin escribir, descontar stock ni avanzar el secuencial; la misma clave con otro cajero, cliente, carrito o método es un error. Un pago rechazado o un faltante de stock no crean venta, así que no consumen la clave.

**Descuento manual del pedido.** Se aplica después de las promociones por línea, sobre el subtotal ya promocionado, y se reparte entre las líneas por mayor resto: `sale_items.discount_cents` incluye la parte prorrateada y la suma de todas las líneas coincide con `sales.discount_cents`, de modo que `discount_cents`, la base y el IVA cuadran al centavo y el tablero (`consistent`) no cambia. `manual_discount_*` conserva el detalle (monto, % pedido, motivo, quién). Anular la factura repone stock igual y la venta anulada conserva el descuento. Ver ADR en [decisiones.md](decisiones.md).

**Premio de fidelidad.** Es un descuento de línea (una unidad de una línea) que va después de las promociones y antes del descuento manual; el IVA se calcula una sola vez sobre la base final. El canje se reserva dentro de la transacción de la venta con un `INSERT ... SELECT ... WHERE disponibles >= 1` y se comprueba `rowsAffected`: si es 0 se aborta todo (`PREMIO_NO_DISPONIBLE`).

**Verificación de integridad (`pnpm db:verify`).** Comprueba, solo con `SELECT`, lo que el modelo promete: `stock_qty` = suma de `stock_movements` y nunca negativo; en ventas completadas, `total = subtotal - descuento + IVA`, suma de ítems = base y descuentos de ítems = descuento de la venta; facturas con número único, secuencia 1..N sin huecos y `counters('invoice')` al día; ventas anuladas con reposición opuesta al consumo; exactamente un pago aprobado por venta con total pagado >= total; y ninguna venta sin factura ni factura sin venta.

**Sugerencia de reposición.** No agrega tablas: se calcula sobre `stock_movements` (tipos `venta` y `anulacion` de los últimos 14 días; ingresos y ajustes se ignoran) y la clave nueva `settings.reorder_cover_days` (entero 1 a 60, por defecto 7). Objetivo = consumo de N días + `min_qty`; cantidad = objetivo - stock, redondeada hacia arriba a 500 (g, ml) o 10 (u). Ver `getReorderSuggestions` en `src/lib/services/inventory.ts`.
