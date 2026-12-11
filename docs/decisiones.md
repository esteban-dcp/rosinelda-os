# Decisiones de diseño (ADR)

## ADR-001: Descuento manual del pedido

**Contexto.** El módulo 2 de las bases pide armar un pedido, aplicar descuentos y calcular subtotal, IVA y total correctos al centavo. Solo existían promociones automáticas por línea (una por línea, la mayor). Faltaba un descuento decidido en caja, controlado por rol y trazable.

**Decisión.**
- Descuento del pedido en % (puntos básicos enteros) o en monto (centavos), con motivo obligatorio de 3 a 120 caracteres. Se calcula en servidor dentro de `createSale` (el cliente solo envía tipo, valor y motivo) con funciones puras (`src/lib/domain/discount.ts`, `totals.ts`).
- Orden: promociones por línea, luego descuento manual sobre `subtotal - promociones`, luego IVA UNA vez sobre la base final con half-up. El monto no puede superar esa base (se rechaza, no se recorta) ni el 100 %.
- Prorrateo entre líneas por mayor resto, ponderado por el total de cada línea tras promociones (empate: menor índice). La suma es exacta y ninguna línea pasa de su propio total. `sale_items.discount_cents` = promoción + parte manual; `sales.discount_cents` = total; `sales.manual_discount_*` guarda el detalle (monto, bps, motivo, usuario).
- Permisos: permiso `sale:discount` (admin y cajero). El administrador llega al 100 %; el cajero tiene un tope configurable `discount_max_bps` (por defecto 1000 = 10 %), validado en servidor con el rol leído de la BD (no el del cliente). En monto, se compara con el % equivalente de la base promocionada usando enteros. El cajero sigue sin editar catálogo, precios, inventario ni ajustes, ni anular facturas.
- Total $0,00 (100 %) se permite: no viola ningún `CHECK` (`>= 0`), la factura y el pago de $0 son válidos, y el stock se descuenta como en cualquier venta. En la práctica solo el administrador lo usa (o un cajero si el tope se configura en 100 %).
- Persistencia: columnas aditivas en `sales` (migración `0002`) con `CHECK` de columna; el mismo `createSale` atómico e idempotente. La huella de idempotencia incluye el descuento: misma clave con otro descuento es `CLAVE_IDEMPOTENCIA_EN_USO`.

**Consecuencias.**
- El tablero no cambia: `sales.discount_cents` sigue siendo el total y `consistent` (pagos = total) se mantiene.
- Anular repone stock igual; la venta y la factura anulada conservan el descuento.
- Por línea no se distingue promoción de manual en `sale_items`; el desglose vive en `sales` (`discount_cents - manual_discount_cents` = promociones). Si se necesitara por línea, habría que añadir una columna.
- Cambiar `discount_max_bps` solo afecta a ventas nuevas; las ventas guardadas no se reevalúan.

## ADR-002: Armador de helados en el POS

**Contexto.** El Anexo de las bases sugiere armar un helado paso a paso. El catálogo ya vende conos "sin bolas; elige tus sabores", sabores por bola y toppings como productos separados, cada uno con su receta.

**Decisión.**
- Asistente "Armar helado" (base → sabores → toppings → resumen) sobre `ui/dialog` (hoja inferior en celular). Lógica pura en `src/app/panel/pos/builder-core.ts` con pruebas de oráculo al centavo.
- Un helado armado NO es un producto nuevo: se agrega como **una línea de carrito por componente** (base, cada sabor × bolas, cada topping × porciones) con `addToCart`. Así el stock baja por receta, las promociones aplican y `createSale`/las acciones no cambian.
- Bases: productos de categoría `cono` y copas (`copa`) cuya descripción diga que los sabores se eligen ("elige tus sabores", "sin bolas"). Topes de bolas en `SCOOP_CAP_BY_BASE`: cono simple 2, cono doble 3, barquillo 3; por defecto cono 2 y copa 4. Toppings: 0–2 porciones de cada uno.
- El total del armador es la suma de componentes sin promociones ni IVA; el pedido y el servidor calculan ambos como siempre. Los topes de stock descuentan lo que ya está en el pedido; los insumos compartidos entre productos (leche, azúcar) los valida el servidor al cobrar (`sin_stock`).

**Consecuencias.** En la factura el helado aparece desglosado por componentes (no como una sola línea "Helado armado").
