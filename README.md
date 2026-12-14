# Rosinelda OS

Sistema de gestión (punto de venta, facturas, inventario, promociones) y sitio público para **La Rosinelda**, heladería de Ibarra (Ecuador). Proyecto individual de **Esteban Morocho ([@esteban-dcp](https://github.com/esteban-dcp))**, creado para **VibeThon 2026** (IEEE Computer Society UTN SBC).

- Producción: <https://rosinelda.siramong.qzz.io>
- Panel de gestión: `/login` → `/panel`
- CI: [![CI](https://github.com/esteban-dcp/rosinelda-os/actions/workflows/ci.yml/badge.svg)](https://github.com/esteban-dcp/rosinelda-os/actions/workflows/ci.yml)

## Evalúa en 2 minutos

**URL:** <https://rosinelda.siramong.qzz.io> · **Entrar:** `/login` → cajero `cajero@rosinelda.test` / `Rosi-Caja-Paila#2026` o administrador `admin@rosinelda.test` / `Rosi-Admin-Paila#2026` (datos ficticios; el login tiene botones para rellenarlos).

| Módulo obligatorio | Dónde verlo | Prueba rápida |
|---|---|---|
| 1 Catálogo | `/panel/catalogo` (admin) | Cambiar un precio: se refleja al instante en el POS y en la carta de `/` |
| 2 Punto de venta | `/panel/pos` | Armar un pedido, aplicar un descuento (el cajero tiene tope) y ver subtotal, IVA 15 % y total al centavo |
| 3 Pago simulado | Cobrar en el POS | Efectivo con vuelto, tarjeta (termina en `0000` = rechazada, no cierra la venta) y transferencia con referencia |
| 4 Facturación | `/panel/facturas` | Número secuencial, imprimir (A4 o ticket 80 mm) y anular con motivo; el QR abre `/verificar/…` |
| 5 Inventario con recetas | `/panel/inventario` | La venta descuenta insumos por receta; "Helados de palo" está **agotado** y no se puede vender |
| 6 Panel de gestión | `/panel` | Ventas del día, más vendidos, stock bajo, forma de pago y gráficos; las cifras cuadran con las ventas (`pnpm db:verify`) |
| 7 Acceso por rol | `/login` | El cajero vende y consulta; no edita catálogo, precios ni inventario (también se rechaza en servidor) |
| 8 Sitio promocional | `/` | Presentación, carta, promociones, contacto y mapa, desde la misma base de datos |

**Extras del Anexo (los 9):** constructor de helado (en el POS y público en `/#arma-tu-helado`), POS táctil para tablet, esqueletos de carga y errores claros, "Helado del día", ticket con QR verificable, cocina (`/panel/cocina`) y pantalla de turnos para TV (`/turnos`), reposición sugerida con lista de compras, **programa de puntos** (cada 10 compras, un helado gratis) y gráficos por hora, por sabor y mapa de calor. Además: PWA instalable, exportación CSV (admin) y API pública de solo lectura.

**Vibe Pack:** logo SVG oficial animado al cargar + paleta de 3 colores (Rojo `#BB1F34`, Amarillo `#FBD356`, Celeste `#7DCBE3`) en toda la interfaz; modo claro/oscuro. Detalle en la [sección 8](#8-vibe-pack).

<!-- SCREENSHOTS -->
## Capturas

Tomadas de la URL de producción con el historial demo cargado (`pnpm db:seed-demo-sales`).

| Sitio público (escritorio) | Sitio público (celular) | Carta con "Helado del día" |
|---|---|---|
| ![Sitio público en escritorio](docs/screenshots/sitio-escritorio.webp) | ![Sitio público en celular](docs/screenshots/sitio-movil.webp) | ![Carta del sitio](docs/screenshots/sitio-carta.webp) |

| Punto de venta (escritorio) | Punto de venta (tablet) | Cocina |
|---|---|---|
| ![POS en escritorio](docs/screenshots/pos-escritorio.webp) | ![POS en tablet](docs/screenshots/pos-tablet.webp) | ![Pantalla de cocina](docs/screenshots/cocina.webp) |

| Panel de resumen | Inventario con reposición sugerida | Factura con QR de demostración |
|---|---|---|
| ![Resumen](docs/screenshots/resumen.webp) | ![Inventario](docs/screenshots/inventario.webp) | ![Factura](docs/screenshots/factura.webp) |

| Panel en celular: venta | Panel en celular: resumen y mapa de calor | Panel en celular: facturas |
|---|---|---|
| ![POS en celular](docs/screenshots/panel-pos-movil.webp) | ![Resumen en celular](docs/screenshots/panel-resumen-movil.webp) | ![Facturas en celular](docs/screenshots/panel-facturas-movil.webp) |

| POS en tablet horizontal |
|---|
| ![POS en tablet horizontal](docs/screenshots/panel-pos-tablet-horizontal.webp) |

<!-- /SCREENSHOTS -->

---

## 1. Qué es y qué resuelve

La Rosinelda necesita dos cosas: **vender y controlar** (caja, facturas, insumos, promociones) y **mostrarse** (menú, promociones, ubicación). Esta app hace ambas sobre una única base de datos: lo que el administrador cambia en el catálogo o en las promociones aparece al instante en el POS y en el sitio público.

### Reglas centrales (de las bases) y cómo se cumplen

| Regla | Implementación |
|---|---|
| Todo contra la BD | Nombres, precios, stock y promociones se leen de la BD dentro de la transacción; el cliente solo envía ids y cantidades. |
| Venta atómica | Venta, ítems, pago, descuento de insumos, movimientos y factura en **una** transacción (`createSale`). |
| Sin stock no se vende | `UPDATE` condicional + `CHECK (stock_qty >= 0)`: no existe deuda de stock. |
| Anular repone stock | `voidInvoice` inserta movimientos `anulacion` y devuelve las cantidades; no borra filas. |
| Pago aprobado cierra la venta | Un pago rechazado solo deja su intento (`payment_attempts.sale_id` nulo); no crea venta ni factura. |
| IVA configurable (15 %) | `settings.iva_bps` (1500 = 15 %), editable en Ajustes; cada venta guarda su snapshot. |
| Dinero en centavos | Todo importe es `INTEGER` en centavos; sin floats. |
| Simulaciones sin datos reales | Pagos simulados, RUC y facturas ficticios, clientes de prueba (ver sección 9). |

### Los 8 módulos obligatorios

| # | Módulo | Ruta | Código | Qué se demuestra / cómo probarlo |
|---|---|---|---|---|
| 1 | Acceso y roles | `/login`, `/panel/sin-permiso` | `src/lib/auth/`, `src/proxy.ts` | Sesión firmada y matriz admin/cajero. Entrar con ambos roles; el cajero ve menú reducido y las acciones de edición son rechazadas en servidor. |
| 2 | Sitio público | `/` | `src/app/(site)/`, `src/components/site/`, `src/lib/services/public-site.ts` | Menú y promociones desde la BD, SEO (`sitemap`, `robots`, JSON-LD), contacto y mapa. Cambiar un precio en el panel y recargar. |
| 3 | Punto de venta | `/panel/pos` | `src/app/panel/pos/`, `src/lib/services/sales.ts` | Carrito, cliente, efectivo con vuelto, tarjeta (rechazo con `0000`), transferencia con referencia. |
| 4 | Facturas | `/panel/facturas`, `/panel/facturas/[id]` | `src/app/panel/facturas/`, `src/lib/services/invoices.ts` | Listado con filtros, detalle imprimible (ticket 80 mm), anulación con motivo (solo admin). |
| 5 | Catálogo | `/panel/catalogo` | `src/app/panel/catalogo/`, `src/lib/services/catalog.ts` | CRUD de productos y categorías con foto (Vercel Blob, WebP). Solo admin edita. |
| 6 | Inventario | `/panel/inventario` | `src/app/panel/inventario/`, `src/lib/services/inventory.ts` | Insumos, alerta de stock bajo, ingresos, ajustes, historial (ledger) y recetas. |
| 7 | Promociones | `/panel/promociones` | `src/app/panel/promociones/`, `src/lib/services/promotions.ts` | Porcentaje o monto fijo por producto, categoría o todo; vigencia; opción de mostrar en el sitio. Efecto en POS y sitio. |
| 8 | Resumen y ajustes | `/panel`, `/panel/ajustes` | `src/app/panel/page.tsx`, `src/lib/services/dashboard.ts`, `settings.ts` | Ventas del día, más vendidos, forma de pago, stock bajo, ventas por hora; datos del negocio, IVA, regla de tarjeta de prueba. |

---

## 2. Stack técnico

| Componente | Tecnología (versión) | Por qué |
|---|---|---|
| Framework | Next.js 16.5 (App Router, `cacheComponents`) + React 19 | Server Components y Server Actions: la lógica y los permisos viven en el servidor. |
| Lenguaje | TypeScript 5 | Tipos de punta a punta, incluido el esquema de la BD. |
| Estilos | Tailwind CSS 4 + tokens propios (`src/styles/brand.css`) | Identidad intercambiable (Vibe Pack) y claro/oscuro con una sola definición. |
| Base de datos | Turso (libSQL) con `@libsql/client` | SQLite administrado, barato y con transacciones; mismo motor en local (`file:`) y producción. |
| ORM / migraciones | Drizzle ORM 0.45 + drizzle-kit | Esquema tipado y migraciones SQL versionadas en `drizzle/`. |
| Hosting y funciones | Vercel | Despliegue desde GitHub, funciones serverless para Server Actions y rutas de subida. |
| Imágenes | Vercel Blob + sharp | Fotos de producto subidas y convertidas a WebP. |
| Autenticación | Propia: `jose` (JWT firmado en cookie) + `scrypt` de Node | Sin dependencia externa; hash con sal por usuario y comparación en tiempo constante. |
| Validación | zod 4 | Entradas de formularios y acciones. |
| Pruebas | Vitest 5 | 755 pruebas (dominio, servicios sobre libSQL real, permisos, contraste, componentes). |
| E2E | Playwright 1.65 | Suite versionada en `e2e/` (`pnpm e2e`) que recorre el checklist de la Fase 1 en un navegador real contra producción (ver sección 7). |
| CI | GitHub Actions | `typecheck`, `lint`, `test` y `build` en cada push y PR. |

Gestor de paquetes: pnpm 11. Node 22.

---

## 3. Arquitectura

```mermaid
flowchart LR
  B[Navegador<br/>sitio público + panel] -->|HTTPS| N
  subgraph V[Vercel]
    N[Next.js 16<br/>Server Components, Server Actions, rutas de subida]
  end
  N -->|libSQL| T[(Turso)]
  N -->|subida de fotos| O[(Vercel Blob)]
  O -.->|URL pública WebP| B
```

### Estructura de carpetas

```
src/
  app/
    (site)/            sitio público (/)
    login/             inicio de sesión
    panel/             pos, facturas, catalogo, inventario, promociones, ajustes, resumen
      */…-core.ts      lógica de cada pantalla, testeable sin UI
  components/          ui/ (base accesible), brand/ (logo, animación), panel/, site/
  lib/
    domain/            reglas puras: dinero, totales, IVA, pagos, número de factura
    services/          casos de uso contra la BD (sales, invoices, inventory, catalog, promotions…)
    auth/              sesión, hash, guards y matriz de permisos
    db/                esquema Drizzle y cliente libSQL
  styles/brand.css     único archivo de tokens (paleta, tipografía, movimiento)
  proxy.ts             redirección optimista a /login si no hay cookie
drizzle/               migraciones SQL (0000 inicial, 0001 idempotencia)
scripts/               migrate, seed, subida y mapeo de fotos
docs/                  database.md, design-system.md, DEMO_CREDENTIALS.md
```

### Venta atómica (`src/lib/services/sales.ts`)

1. Todo se lee **dentro** de la transacción (productos, precios, promociones, stock, IVA); el cliente solo envía ids y cantidades.
2. Se calculan totales con funciones puras del dominio (`totals.ts`, centavos enteros).
3. Se evalúa el pago simulado. Si es **rechazado**, solo se inserta el intento (`sale_id` nulo) y no hay venta.
4. Si es aprobado, una sola transacción inserta: venta, `sale_items` (con snapshot de nombre y precio), pago, movimientos `venta` y la factura.
5. Descuento de stock con `UPDATE supplies SET stock_qty = stock_qty - n WHERE id = ? AND stock_qty >= n`; si no afecta fila, se aborta todo (y `CHECK >= 0` es la red de seguridad).
6. El secuencial sale de `counters` con `INSERT … ON CONFLICT DO UPDATE … RETURNING`, dentro de la misma transacción.
7. **Idempotencia:** el POS envía una clave UUID por intento; `sales.idempotency_key` es `UNIQUE`. Un reintento devuelve la venta original sin escribir ni descontar de nuevo; la misma clave con otro carrito es un error.

### Anulación

`voidInvoice` (solo admin, motivo obligatorio) marca la factura como `anulada` y la venta como `anulada`, e inserta movimientos `anulacion` que devuelven cada insumo. No se borra nada; la suma del ledger sigue coincidiendo con `stock_qty`. La factura conserva su número.

### Autorización en servidor

`src/lib/auth/permissions.ts` define la matriz; `proxy.ts` solo hace una comprobación optimista de cookie. Cada página y Server Action verifica firma, usuario activo y rol con `requirePermission`/`assertPermission`; ocultar un botón nunca es la defensa.

| Acción | Admin | Cajero |
|---|:-:|:-:|
| `sell` (vender) | sí | sí |
| `invoice:view`, `catalog:view`, `inventory:view`, `promo:view`, `dashboard:view` | sí | sí |
| `invoice:void` (anular) | sí | no |
| `catalog:edit`, `price:edit` | sí | no |
| `inventory:edit` (ingresos, ajustes, recetas) | sí | no |
| `promo:edit` | sí | no |
| `settings:edit` (Ajustes, IVA) | sí | no |
| `report:export` (descargar CSV de ventas, inventario y compras) | sí | no |

### Seguridad

- **Contraseñas:** hash `scrypt` con sal aleatoria por usuario (`src/lib/auth/password.ts`); nunca se guardan ni se registran en claro.
- **Sesión:** JWT firmado HS256 en una cookie `httpOnly`, `sameSite=lax` y `secure` en producción; expira solo y se revalida en servidor (firma, usuario activo y rol) en cada página y acción.
- **Roles en servidor:** la matriz admin/cajero se verifica en el servidor (`requirePermission`/`assertPermission`), también en las rutas de exportación a CSV (solo admin); ocultar un botón no es la defensa.
- **Intentos de login:** límite de 5 fallos por IP + correo en 10 minutos. Limitación honesta: el contador vive en la memoria de cada instancia, así que en un despliegue con varias instancias o tras un reinicio el límite no es global.
- **Cabeceras** (`next.config.ts`): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (sin cámara, micrófono, geolocalización ni pagos), `Cross-Origin-Opener-Policy: same-origin` y una `Content-Security-Policy-Report-Only` (solo informa, no bloquea; admite `'unsafe-inline'` por los scripts en línea de Next).
- **Secretos:** `SESSION_SECRET`, el token de Turso y el de Blob viven solo en variables de entorno (Vercel / `.env.local` ignorado por git); ningún secreto está en el repositorio.
- **CSV:** las celdas de texto que empiezan por `=`, `+`, `-`, `@`, tabulador o retorno se prefijan con `'` para evitar la inyección de fórmulas en Excel o Sheets.

### Decisiones clave

| Decisión | Por qué |
|---|---|
| Dinero en centavos enteros; IVA en puntos básicos | Sin errores de redondeo de punto flotante. |
| Insumos en unidad base entera (g, ml, u) | Recetas sin fracciones; stock exacto. |
| Libro de movimientos (`stock_movements`) | Auditoría completa: cada cambio de stock tiene origen, usuario y signo. |
| Snapshot en `sale_items` y `sales.iva_bps` | Cambiar precio, nombre o IVA no altera facturas ya emitidas. |
| `payment_attempts` con `sale_id` nulo para rechazados | Queda traza de cada intento sin crear ventas fantasma. |
| IVA calculado una sola vez sobre la base, redondeo half-up | Evita el doble redondeo por línea; el total cuadra con la factura. |
| Transacciones de escritura serializadas (libSQL) | Dos ventas por la última unidad: exactamente una triunfa. |

---

## 4. Mapa de la base de datos

15 tablas (esquema en `src/lib/db/schema.ts`, migraciones `drizzle/0000` a `0006`). Detalle de decisiones en [`docs/database.md`](docs/database.md).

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
```

(`counters` y `settings` son tablas clave-valor sin relaciones. El diagrama con todas las columnas está en `docs/database.md`.)

| Tabla | Propósito |
|---|---|
| `users` | Cuentas del panel: correo, hash scrypt, rol (`admin`/`cajero`), activo. |
| `categories` | Categorías del menú (sabor, cono, copa, topping, bebida, otro). |
| `products` | Productos a la venta: precio en centavos, foto, activo, orden. |
| `promotions` | Descuento porcentual o fijo por producto, categoría o todo; vigencia; visible en el sitio. |
| `supplies` | Insumos con unidad base, existencias, mínimo y costo por unidad base. |
| `recipe_items` | Receta: cuánto de cada insumo consume un producto. |
| `stock_movements` | Libro de movimientos de stock (ingreso, venta, anulación, ajuste). |
| `customers` | Clientes (cédula, RUC, pasaporte); incluye "Consumidor final". |
| `sales` | Cabecera de venta: totales, IVA aplicado, estado, clave de idempotencia. |
| `sale_items` | Líneas con snapshot de nombre y precio, descuento y promoción usada. |
| `payment_attempts` | Cada intento de pago (aprobado o rechazado) con método, monto y referencia. |
| `invoices` | Factura interna por venta: secuencial, etiqueta `001-001-…`, estado, motivo de anulación. |
| `loyalty_redemptions` | Canjes del programa de puntos (helado gratis): cliente, venta del canje, producto regalado y descuento. |
| `counters` | Secuencial atómico (factura). |
| `settings` | Configuración del negocio, IVA y regla de tarjeta rechazada. |

---

## 5. Uso de la inteligencia artificial

El proyecto se construyó con **Claude Code (Anthropic)**, dirigido por el participante. No se usaron otras herramientas de IA generativa para escribir código. El método fue **delegar en subagentes por zona de archivos** (dominio y servicios, interfaz, pruebas, datos de demostración), con modelos distintos según la tarea: Sonnet para lógica, datos y pruebas; Opus para el pulido visual y de interacción; y un revisor aparte para auditar seguridad y datos. Cada ola de trabajo terminó en commits atómicos, CI en verde y despliegue solo con la CI en verde.

| Lo delegó a la IA | Lo decidió y verificó el humano |
|---|---|
| Borradores del esquema Drizzle, servicios, pantallas y componentes | Reglas de negocio tomadas de las bases oficiales (stock, anulación, IVA, pagos, fidelidad) |
| Pruebas unitarias, de integración y E2E | Arquitectura: transacción única, centavos, ledger, permisos en servidor ([ADRs](docs/decisiones.md)) |
| Conversión y mejora de fotos, generador del historial demo | Qué descartar: un escalador con IA dejaba las fotos con aspecto plástico y se descartó; se usó remuestreo Lanczos desde los originales |
| Auditorías de accesibilidad, rendimiento y seguridad | Revisión de cada pantalla en navegador real, despliegue y manejo de secretos |

**Control de calidad (cómo no confiar a ciegas en la IA)**

- **Oráculos independientes**: los totales esperados se calculan aparte (otra implementación o SQL directo), no con la misma función que se prueba. El historial demo se contrasta con consultas SQL independientes.
- **Concurrencia**: dos ventas por la última unidad (una triunfa), 20 ventas simultáneas con números de factura consecutivos, 10 reintentos con la misma clave (una sola venta).
- **`pnpm db:verify`**: 10 reglas de integridad sobre la base real (stock = suma de movimientos, totales de ventas = suma de ítems, facturas sin huecos, un pago aprobado por venta, canjes de fidelidad coherentes). Corre también en la CI sobre una base sembrada.
- **E2E con Playwright sobre la URL de producción**: 35 casos funcionales (más 10 pasadas de accesibilidad) que usan el navegador como el jurado, incluida la verificación pública del QR y una venta completa desde un celular de 390 px.
- **Accesibilidad medida** con axe-core en claro y oscuro, celular y escritorio (0 violaciones serias) y Lighthouse; contraste AA de toda la paleta por prueba automática.
- **CI obligatoria** (typecheck, lint, test, build, integridad) y regla de no desplegar con la CI en rojo.
- **Hallazgos reales que atrapó este proceso**: contraste insuficiente de una insignia en modo oscuro (axe), una prueba que dependía de una variable de entorno (CI), datos de demostración que contradecían el README (auditoría final).

**Código reutilizado.** Se reaprovecharon de forma selectiva patrones de un proyecto propio anterior (**yayis-os**): tokens de diseño, componentes base y patrones de pruebas. Se reescribió todo lo que dependía de PostgreSQL y toda la lógica de negocio de La Rosinelda.

El historial de commits (`git log`) y el [`CHANGELOG.md`](CHANGELOG.md) muestran el proceso: andamiaje, CI, dominio con tests, esquema, venta atómica, un commit por módulo, y luego los extras y las auditorías.

---

## 6. Cómo ejecutar en local

Requisitos: **Node 22+** y **pnpm**.

```bash
pnpm install
cp .env.example .env.local     # completar los valores (ver abajo)
pnpm db:migrate                # aplica drizzle/*.sql
pnpm db:seed --reset           # datos de demostración (borra y repuebla)
pnpm db:seed-demo-sales        # historial demo de ventas (~14 días; opcional)
pnpm db:verify                 # integridad de la BD (solo lectura; código 1 si algo falla)
pnpm dev                       # http://localhost:3000
```

Variables de entorno (`.env.example`, sin valores):

| Variable | Uso |
|---|---|
| `TURSO_DATABASE_URL` | URL de Turso, o `file:./local.db` en local |
| `TURSO_AUTH_TOKEN` | Token de Turso (no se necesita con archivo local) |
| `BLOB_READ_WRITE_TOKEN` | Subida de imágenes a Vercel Blob |
| `SESSION_SECRET` | Firma de la cookie de sesión (mínimo 32 caracteres) |

**Despliegue en Vercel:** importar el repositorio, definir las cuatro variables en el proyecto, conectar un store de Vercel Blob y apuntar `TURSO_DATABASE_URL` a la base de Turso (ejecutar `db:migrate` y `db:seed` contra ella). Los secretos **nunca** se versionan: `.env*` está en `.gitignore` y `.vercelignore` excluye assets pesados y secretos.

**Historial demo de ventas (opcional).** `pnpm db:seed-demo-sales` (`scripts/seed-demo-sales.ts`, generador en `scripts/demo-sales.ts`) puebla ~14 días de actividad para que el tablero, "Helado del día", la reposición sugerida, cocina y fidelidad tengan datos. No inserta filas a mano: cada venta, canje, anulación, ingreso de stock y cambio de estado de cocina pasa por el mismo código de producción (`createSale`, `voidInvoice`, `advanceFulfillment`, `receiveStock`, `adjustStock`) con el reloj inyectado (`deps.now`), así facturas, pagos, stock y movimientos son coherentes y `pnpm db:verify` sigue en 10/10. Es determinista (semilla fija, `--seed N`), no borra nada y aborta si ya hay ventas salvo `--force`; ejecútelo tras `db:seed --backdate-days 15` (con 0, el valor por defecto, el seed fecha el "Stock inicial" al momento de sembrar; con 15 queda antes del periodo y el historial de inventario es cronológico). Deja Palitos en 0 por un conteo físico de cierre y Café, Fresas y Maracuyá bajo el mínimo. Contra Turso hace una ida y vuelta por consulta, así que tarda unos minutos.

### API (rutas del mismo proyecto)

El backend vive en rutas de API de Next (`src/app/api/`), solo lectura y sin autenticación; reutilizan las consultas del sitio público (`src/lib/services/public-site.ts`), así que muestran lo mismo que el sitio. Los importes van en centavos enteros y ya formateados; no emiten cabeceras CORS (solo mismo origen).

| Método y ruta | Respuesta | Caché |
|---|---|---|
| `GET /api/health` | `200` `{ status, version, time, db: { ok, latencyMs } }`; `503` si la BD no responde (`SELECT 1`, tope 3 s). Sin datos sensibles. | `no-store` |
| `GET /api/public/menu` | `{ currency, categories: [{ id, name, kind, products: [{ id, name, description, priceCents, price, imageUrl }] }] }`: solo productos activos. | `s-maxage=15, stale-while-revalidate=30` |
| `GET /api/public/promotions` | `{ currency, promotions: [{ id, name, kind, value, valueLabel, scope, productName, categoryName, endsAt, imageUrl }] }`: solo activas, vigentes y marcadas para el sitio. | `s-maxage=15, stale-while-revalidate=30` |

### Verificación de integridad y extras

- `pnpm db:verify` (`scripts/verify.ts`, `src/lib/services/integrity.ts`) recalcula en solo lectura las invariantes de la BD configurada (stock = suma del ledger, totales de venta, descuentos, secuencia de facturas, reposición por anulación, pagos, venta↔factura) e imprime ✔/✘ por regla.
- Resumen: gráfico "Ventas por sabor" y chip "Helado del día" en el sitio (sabor activo más vendido de los últimos 7 días).
- Programa de puntos "cada 10 compras, un helado gratis" (Anexo; ADR-004): solo clientes identificados, contador derivado de las ventas completadas (sin columna acumulada), canje atómico dentro de `createSale` (una unidad de una línea cono/copa/sabor, hasta el tope de Ajustes; no combina con Consumidor final). Tarjeta de progreso y botón "Canjear helado gratis" en el POS, línea "Premio de fidelidad" en factura y ticket, y chip en el sitio público. Se configura en Ajustes → Fidelidad (`loyalty_enabled`, `loyalty_every`, `loyalty_reward_cap_cents`).
- Inventario: "Sugerencia de reposición" (consumo medio de 14 días, cobertura y cantidad para los días de `reorder_cover_days`, 7 por defecto, editable en Ajustes) con aviso en el Resumen.

---

## 7. Instrucciones de prueba para el jurado

### Credenciales de demostración

Datos ficticios creados por `pnpm db:seed` (solo para el jurado y pruebas; no son credenciales reales).

| Rol | Correo | Contraseña |
|---|---|---|
| Administrador | `admin@rosinelda.test` | `Rosi-Admin-Paila#2026` |
| Cajero | `cajero@rosinelda.test` | `Rosi-Caja-Paila#2026` |

Datos útiles: tarjeta rechazada con últimos 4 dígitos `0000` (configurable en Ajustes); clientes ficticios Consumidor final (`9999999999999`), cédula `1000000001` y RUC `1000000002001`. Con el historial demo cargado, los insumos **Café**, **Fresas** y **Maracuyá** están bajo el mínimo (alerta y reposición sugerida) y **Palitos** está agotado (0 por un conteo físico de cierre): los "Helados de palo" aparecen agotados en el POS y no se pueden vender. Para volver a este estado desde cero (el seed fecha el stock inicial 15 días atrás, antes del periodo demo):

```bash
pnpm db:seed --reset --backdate-days 15 && pnpm tsx scripts/ensure-settings.ts && pnpm tsx scripts/apply-photos.ts && pnpm db:seed-demo-sales
```

**Uso remoto explícito:** `--reset` solo corre contra una base local (`file:`). Contra una base remota (Turso) aborta con código 1 salvo que se agregue `--allow-remote` (`pnpm db:seed --reset --allow-remote`); el borrado va en una sola transacción.

### Recorrido sugerido (5 minutos)

1. **Cajero** → entrar en `/login` con el cajero → `/panel/pos`.
2. Vender **en efectivo con vuelto**: agregar productos, pagar con más efectivo del total y comprobar el vuelto.
3. Intentar cobrar con **tarjeta** terminada en `0000`: queda rechazada y no se crea venta; reintentar con otra terminación o por **transferencia** con número de referencia.
4. Abrir la **factura** generada en `/panel/facturas`, ver el detalle e **imprimirla** (ticket de 80 mm).
5. Revisar `/panel/inventario` (stock descontado y movimientos) y `/panel` (ventas del día, más vendidos, forma de pago).
6. En `/panel/pos`, "Helados de palo" aparece **agotado** (no hay **Palitos**); en `/panel/inventario` hay 3 insumos bajo el mínimo (Café, Fresas, Maracuyá) y 1 agotado, con la reposición sugerida.
7. **Administrador** → salir y entrar con el admin → `/panel/facturas` → **anular** la factura con un motivo → comprobar en inventario que el stock se **devolvió** (movimientos `anulacion`).
8. En `/panel/catalogo` cambiar un precio y en `/panel/promociones` crear o editar una promoción (activa y visible en el sitio); verlo en `/panel/pos` y en el sitio público `/`.
9. Volver como **cajero** y comprobar que no puede editar catálogo, precios, inventario, promociones ni ajustes (sin botones de edición; acceso directo a esas acciones es rechazado por el servidor).
10. **Extras**: en el POS usar **Armar helado**, aplicar un **descuento manual** (el cajero tiene tope; el admin no) e identificar a un cliente para el **programa de puntos** (Mateo Cevallos tiene un premio disponible); en `/panel/cocina` mover un pedido a Listo y mirar `/turnos`; escanear el **QR** del ticket (abre `/verificar/…`); en `/panel` revisar el mapa de calor y, como admin, **Descargar CSV**; en `/panel/inventario`, la **lista de compras**.

### Pruebas automatizadas

```bash
pnpm vitest run --pool=forks --maxWorkers=1   # 53 archivos, 755 pruebas
pnpm typecheck                                # next typegen && tsc --noEmit
pnpm lint                                     # eslint
pnpm build                                    # lo ejecuta también la CI
```

Accesibilidad: `npx playwright test e2e/a11y.spec.ts` recorre sitio y panel con axe-core (WCAG 2 A/AA, claro/oscuro, celular/escritorio; solo lectura). Método, resultados y Lighthouse en [docs/accesibilidad.md](docs/accesibilidad.md).

(`pnpm test` equivale a `vitest run`; con los flags indicados se limita la memoria.) Las pruebas de servicios corren contra una base libSQL real en archivo temporal, no contra mocks.

| Grupo | Pruebas | Qué cubre |
|---|--:|---|
| `src/lib/domain/` | 205 | Dinero, totales con promociones, descuento manual, premio de fidelidad e IVA (half-up), pagos simulados, número de factura |
| `src/lib/services/` | 299 | Venta atómica e idempotente, stock y anulación, concurrencia, inventario y reposición, promociones, ajustes, cocina, fidelidad (incluida la carrera de dos canjes), integridad (`db:verify`), historial demo, API pública, migraciones |
| `src/lib/auth/` | 62 | Matriz de permisos admin/cajero, sesión firmada, login |
| `src/app/**` | 109 | Carrito, cobro, constructor de helado, descuento, anulación, catálogo, ajustes, cocina, manifest y service worker, QR de la factura |
| `src/styles/contrast.test.ts` | 53 | Contraste AA de la paleta oficial (claro y oscuro) |
| `src/components/**` | 21 | Ilustración por sabor y horario de apertura del sitio |
| `src/lib/pwa/` | 6 | Service worker real: solo cachea estáticos y `/offline`, nunca datos |

#### Pruebas E2E (Playwright, contra producción)

```bash
pnpm e2e                                          # https://rosinelda.siramong.qzz.io
E2E_BASE_URL=http://localhost:3000 pnpm e2e   # otro entorno
PLAYWRIGHT_CHROMIUM_PATH=/ruta/a/chromium pnpm e2e            # navegador instalado a mano (opcional)
```

`playwright.config.ts` y `e2e/{produccion,produccion2,verificar-turnos,movil}.spec.ts`: 35 casos en serie y con un solo worker, que usan el navegador como lo haría el jurado (roles y etiquetas accesibles, esperas por condiciones, sin pausas fijas). Los valores esperados se calculan del estado real (precios del POS, recetas y stock leídos de la interfaz; IVA del 15 % con un oráculo aparte, no con la función de la app):

| Caso | Qué comprueba |
|---|---|
| a | El sitio público carga con productos, fotos y promociones reales |
| b | El cajero inicia sesión y no ve Ajustes en el menú |
| c | Venta en efectivo: vuelto correcto, factura con número, IVA 15 % y stock descontado según la receta |
| d | Tarjeta terminada en `0000` rechazada: no cierra la venta, no descuenta stock, no crea factura y el intento queda guardado |
| e | Tarjeta válida aprueba y descuenta stock |
| f | Transferencia con referencia: sin confirmar queda pendiente; confirmada cierra la venta |
| g | Venta sin stock bloqueada (producto agotado y carrito obsoleto tras otra venta), sin cambios de stock ni facturas |
| h | El cajero no accede a Ajustes (redirige a `/panel/sin-permiso`) ni edita catálogo, precios, promociones o inventario; los endpoints de edición responden 403 |
| i | El admin anula una factura con motivo y el stock se repone exactamente (comprobado numéricamente) |
| j | El admin cambia un precio y se ve en el sitio público y en el POS; luego se revierte |
| k | Los números de factura creados son distintos y consecutivos (los rechazos no consumen número) |
| l | Armar helado: una línea de carrito por componente, promoción y total al centavo, stock bajado por receta |
| m | Cocina: el pedido entra "en preparación", avanza de a un paso a listo y entregado, y el anulado no aparece |
| p1–p3 | Descuento manual (% y monto): el cajero no pasa su tope, el motivo es obligatorio, la factura lo muestra; el administrador no tiene tope |
| q | La factura trae el QR de demostración y el botón de ticket de 80 mm |
| r | PWA: `manifest`, `sw.js` y `/offline` responden 200 |
| s | API pública: `health`, menú y promociones con la forma esperada y precios en centavos enteros |
| t1–t4 | Puntos: 10 compras de un cliente nuevo, el Consumidor final no acumula, canje con tope y totales al centavo, y anular la venta del canje libera el premio |
| u | Inventario: un insumo bajo el mínimo muestra su reposición sugerida |
| v | "Helado del día" del sitio coincide con el Resumen |
| w | `pnpm db:verify` contra la base real termina con código 0 (10 reglas) |
| QR a–g | El QR del ticket abre `/verificar/…` sin sesión (VÁLIDA, sin datos personales), pasa a ANULADA al anular, un token alterado da 404 idéntico, `/turnos` muestra solo números de pedido y la cocina avisa si falla el refresco |
| Móvil | El cajero vende en efectivo desde 390 px y no hay scroll horizontal en ninguna pantalla |

La suite **crea ventas reales**: ejecútela solo contra una base de demostración y restáurela después con `pnpm db:seed --reset` (el seed vuelve a poner las fotos del manifiesto y los ajustes).

---

## 8. Vibe Pack

<!-- VIBE-PACK -->
El Vibe Pack oficial (logo, guía visual y fuente) está aplicado en toda la app por **tokens** (guía completa en [`docs/design-system.md`](docs/design-system.md)):

| Elemento | Dónde | Cómo cambiarlo |
|---|---|---|
| Logo SVG | `public/brand/logo.svg` (vectorial, 7 HEX del logo), `emblem.svg` (helado, para ≤ 64 px), `src/app/icon.svg`, `apple-icon.png`, `opengraph-image.png`; componentes `BrandMark` (estático) y `LogoSvg` (inline) | Optimizar el nuevo SVG con `pnpm dlx svgo@3 --config scripts/svgo.logo.mjs -i <logo.svg> -o public/brand/logo.svg` y regenerar todo con `node scripts/logo-assets.mjs`. |
| Paleta de 3 colores | `--brand-1..3` en `src/styles/brand.css`: **rojo `#BB1F34`** (CTA), **celeste `#7DCBE3`** (fondos frescos), **amarillo `#FBD356`** (promos). Café `#61340E`/`#875C38`, beige `#D9C090` y blanco son neutros del logo | Editar los HEX, copiar el rojo a `brand-meta.ts` y correr `contrast.test.ts` (falla si algo baja de AA). |
| Micro-animación | `LogoReveal` (`src/components/brand/logo-reveal.tsx`) + `.vp-logo` en `motion.css`: el logo se arma por colores al cargar (≤ 1,2 s) y se vuelve a armar al pasar el cursor por el logo de la cabecera | Reemplazar el componente manteniendo sus props o cambiar los keyframes `vp-logo-*`. |
| Fuente | Myriad Pro Bold (oficial, `next/font/local`) en títulos, menú y botones; Open Sans (respaldo oficial) en texto corrido y cursiva, ambas en `src/app/layout.tsx` | Cambiar la familia en `layout.tsx` y `--font-*` en `brand.css`. |

<!-- /VIBE-PACK -->

---

## 9. Simulaciones y límites

- **Pagos:** no hay pasarela. Efectivo, tarjeta y transferencia son simulados; la tarjeta se rechaza por regla (últimos 4 = `0000`, configurable).
- **Facturas:** documentos **internos**, sin conexión al SRI; el RUC del negocio (`1790000000001`) es ficticio y la razón social dice "demostración".
- **Datos:** usuarios, clientes, insumos, recetas y existencias son de prueba.
- **Precios:** son de demostración, porque la heladería no publica su lista de precios.
- **Datos reales del local** usados en el sitio: dirección (Bartolomé García 345 y Av. Teodoro Gómez de la Torre, Ibarra), teléfono (06) 264-0108, horario y redes (Instagram `rosinelda_ec`, Facebook `rosineldaec`). Provienen de **fuentes públicas** y pueden estar desactualizados.
- Solo hay una sucursal y un punto de emisión; no hay impuestos distintos del IVA.

---

## 10. Créditos y licencia

- **Autoría:** Esteban Morocho ([@esteban-dcp](https://github.com/esteban-dcp)). Obra individual, hecha para el concurso.
- **VibeThon 2026**, organizado por IEEE Computer Society UTN SBC (el concurso no es titular del código).
- Patrocinadores según las bases: **Rosinelda**, **MaxxNet** y **Skysitcom / GrupoSky**.
- Los assets de marca de La Rosinelda se usan únicamente con fines del concurso.
- Desarrollo asistido por Claude Code (Anthropic), ver sección 5.

**Licencia:** el código se publica bajo licencia [MIT](LICENSE). El logo, las fotos de producto y la marca de La Rosinelda **no** están incluidos en esa licencia: se usan solo con fines del concurso (ver [NOTICE](NOTICE)). Historial de cambios en [CHANGELOG.md](CHANGELOG.md).
