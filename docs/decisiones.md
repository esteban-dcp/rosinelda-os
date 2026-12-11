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

## ADR-003: Pantalla de cocina (estado del pedido)

**Contexto.** El Anexo de las bases sugiere una pantalla de cocina con los estados "en preparación", "listo" y "entregado". Hasta ahora una venta cobrada no decía nada sobre su preparación.

**Decisión.**
- Dos columnas aditivas en `sales` (migración `0003`, `ALTER TABLE ... ADD COLUMN` escrita a mano como la `0002`): `fulfillment_status` (`NOT NULL`, `CHECK` en los tres estados, por defecto `entregada`) y `fulfillment_updated_at` (epoch ms, nullable), más el índice `(fulfillment_status, created_at)`. El estado vive en la venta (no en una tabla nueva) porque es 1:1 con ella y no tiene historial.
- El valor por defecto `entregada` deja las ventas existentes fuera del tablero; `createSale` inserta explícitamente `en_preparacion`, sin tocar su contrato, atomicidad ni idempotencia (un reintento con la misma clave no vuelve a crear ni a reabrir el pedido).
- `advanceFulfillment` (`src/lib/services/kitchen.ts`) solo avanza un paso (`en_preparacion` -> `lista` -> `entregada`): no retrocede ni salta (`TRANSICION_INVALIDA`). Pedir el estado en el que ya está (doble clic o dos pantallas) responde ok sin escribir. El `UPDATE` es condicional al estado anterior y a que la venta siga completada, así que una carrera no pisa otro cambio ni una anulación.
- Las ventas anuladas no aparecen en cocina y no se pueden avanzar (`VENTA_ANULADA`); conservan el estado que tenían. El tablero muestra además las entregadas de los últimos 30 min (contexto; las previas a la migración cuentan por su fecha de venta).
- Permisos: `kitchen:view` y `kitchen:update`, para administrador y cajero, verificados en servidor. No son permisos de edición: el cajero sigue sin `*:edit` ni `invoice:void`.
- Los ítems se agrupan por nombre dentro de cada venta, de modo que los componentes del armador de helados (ADR-002) salen en una sola tarjeta.
- Actualización: el cliente llama `router.refresh()` cada 5 s mientras la pestaña esté visible (pausa si está oculta y se pone al día al volver). No hay WebSockets; el costo es una lectura pequeña por pantalla abierta cada 5 s.

**Consecuencias.** Primero hay que aplicar la migración `0003` en Turso y luego desplegar (el código nuevo escribe y lee las columnas nuevas). No hay vuelta atrás de estado (corregir un "listo" por error exige editar la BD). Cocina no interviene en el cobro, el stock ni la factura.

