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
