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


## ADR-004: Programa de puntos "cada 10 compras, un helado gratis"

**Contexto.** El Anexo de las bases pide un programa de fidelidad. Toca el corazón de la venta (totales al centavo, ventas atómicas), así que se diseñó para no cambiar ningún invariante existente.

**Decisión.**
- **Quién acumula.** Solo los clientes identificados (tabla `customers`). "Consumidor final" (RUC `9999999999999`) ni acumula ni canjea: la UI dice "Identifica al cliente para acumular puntos" y el servidor rechaza un canje a Consumidor final (`PREMIO_CLIENTE_INVALIDO`). Una compra = una venta `completada`; las anuladas no cuentan.
- **Derivado, no acumulado.** `ganados = floor(compras / N)` y `disponibles = max(0, ganados - canjes activos)` se calculan por consulta (`src/lib/services/loyalty.ts`). Una columna acumulada podría desincronizarse al anular una venta, al fallar un cobro a medias o con dos cajas a la vez; la consulta lee la misma fuente de verdad que las facturas. Costo: dos `COUNT` indexados por cliente.
- **Canje.** Tabla `loyalty_redemptions` (`sale_id` único, FK al cliente, la venta y el producto, `discount_cents >= 0`). Un canje está **activo** mientras su venta siga completada: anular la venta que canjeó **libera** el premio.
- **Qué se regala.** El cajero elige UNA línea elegible del pedido (productos activos de categorías `copa`, `cono` o `sabor`) y se regala UNA unidad. Valor = `min(neto unitario tras promoción, tope)`, con neto unitario = `floor(neto de la línea / cantidad)` (nunca regala más de lo que vale una unidad) y tope `loyalty_reward_cap_cents` (por defecto $4,50). Una línea ya gratis no tiene valor (`PREMIO_SIN_VALOR`) y no consume el premio.
- **Orden de cálculo.** Promociones por línea -> premio de fidelidad (descuento de línea) -> descuento manual del pedido, prorrateado sobre lo que queda -> IVA una sola vez sobre la base final, half-up. `sale_items.discount_cents` = promoción + premio + parte manual; `sales.discount_cents` = total; el detalle del premio vive en `loyalty_redemptions`. El tope del cajero para el descuento manual se mide sobre la base tras promociones y premio. `computeTotals` recibe el canje como parámetro opcional (sin él, ningún resultado cambia).
- **Atomicidad y carreras.** El servidor nunca confía en el cliente (solo recibe el producto de la línea): dentro de la transacción de `createSale` recalcula elegibilidad, línea, valor y tope, y comprueba la disponibilidad antes del cobro (así un premio inexistente no deja intentos de pago). Tras insertar la venta reserva el canje con un único `INSERT ... SELECT ... WHERE (compras sin contar esta venta / N) - canjes activos >= 1` y comprueba `rowsAffected`; si es 0 aborta TODO (venta, stock, pago, factura) con `PREMIO_NO_DISPONIBLE`. La venta que se está creando no cuenta como compra de su propio canje (con 9 compras no se canjea en la décima). Dos cobros simultáneos con el mismo premio: uno gana, el otro falla sin dejar nada (probado, incluido 5 cobros con 2 premios). Un pago rechazado, un efectivo insuficiente o la falta de stock no consumen el premio.
- **Idempotencia.** La firma del POS incluye el canje; en servidor la misma clave con otro canje (o con/sin canje) es `CLAVE_IDEMPOTENCIA_EN_USO`, y el reintento idéntico devuelve la misma venta sin consumir otro premio.
- **Anulación y clawback.** Anular la venta del canje devuelve el premio. Si se anula una compra anterior y eso deja `ganados < canjes activos` (el premio ya se había canjeado), `disponibles` se **acota a 0** y no se revierte ni se cobra la venta del premio (sin clawback): sería un efecto retroactivo sobre una venta cerrada y facturada. Consecuencia aceptada: el cliente no pierde lo ya entregado, pero tampoco acumula crédito negativo.
- **Permisos.** Cajero y administrador pueden canjear (es una venta, permiso `sell`). El cajero sigue sin editar catálogo, precios, inventario ni ajustes, ni anular facturas. Ajustes (`settings:edit`, solo administrador) → "Fidelidad": `loyalty_enabled`, `loyalty_every` (2 a 50) y `loyalty_reward_cap_cents` (dólares con 2 decimales, >= 0), con validación por campo. Desactivado: no se muestra progreso ni se canjea (`PREMIO_DESACTIVADO`); el contador derivado sigue existiendo.
- **Integridad.** Regla `loyalty-redemptions` en `db:verify` (ver `docs/database.md`).
- **Migración.** `0004_loyalty_points.sql`: solo `CREATE TABLE` y dos `CREATE INDEX`, sin tocar tablas existentes.

**Consecuencias.**
- Aplicar la migración `0004` en Turso ANTES de desplegar (el código nuevo lee la tabla al vender con canje y al abrir la factura) y correr `pnpm tsx scripts/ensure-settings.ts` para sembrar los tres ajustes (sin ellos rigen los valores por defecto: activado, 10, $4,50).
- Cambiar `loyalty_every` o el tope **recalcula** premios y reglas de integridad de forma retroactiva (el contador es derivado): subir N puede dejar `disponibles` en 0 para quien ya tenía premio ganado sin canjear. Es el precio de no guardar un acumulado; `db:verify` puede avisar en canjes viejos que superen el nuevo tope o el nuevo N.
- Un cliente que ya recibió un premio y cuyas compras se anulan no pierde el helado entregado (sin clawback).
- El canje es por producto: no distingue dos líneas del mismo producto (el servidor las funde en una, como siempre).
- Alternativa descartada: columna `points` en `customers` actualizada en la venta. Más rápida de leer, pero exige mantenerla en cada anulación y cada reintento; el riesgo de desincronización supera el costo de dos `COUNT`.
