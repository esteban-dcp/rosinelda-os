# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). El proyecto se construyó en una sola jornada (viernes 11 de diciembre de 2026, hora de Guayaquil), así que las fases siguen el historial de git (`git log`) en vez de números de versión.

## [Sin publicar]

### Añadido
- Exportación a CSV solo para el administrador (permiso `report:export`; el cajero recibe 403 y no ve los botones): ventas del periodo (`/panel/exportar/ventas`, con `desde`/`hasta` o el periodo del Resumen), inventario (`/panel/exportar/inventario`) y lista de compras (`/panel/exportar/compras`). UTF-8 con BOM, comillas RFC 4180, importes en dólares con 2 decimales calculados desde centavos y protección contra inyección de fórmulas.
- "Imprimir lista de compras" en la sugerencia de reposición del inventario (vista de impresión solo con la lista).
- `pnpm db:seed --backdate-days N`: fecha el "Stock inicial" N días atrás para que el historial de inventario sea cronológico antes del historial demo.
- Job `integridad` en CI: migra una BD local, siembra, genera el historial demo y ejecuta `pnpm db:verify` (falla si hay violaciones).
- Cabeceras de seguridad (nosniff, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`) y `Content-Security-Policy-Report-Only`.
- `LICENSE` (MIT para el código), `NOTICE` (marca, logo y fotos de La Rosinelda solo para el concurso) y este registro de cambios.

### Cambiado
- Historial demo coherente: el conteo físico final deja **Palitos en 0** (los "Helados de palo" quedan agotados en el POS) y Café, Fresas y Maracuyá bajo el mínimo.
- Resumen: la tarjeta "Ingresos" muestra el desglose Subtotal, Descuentos e IVA a todo su ancho en escritorio.

## Fase 1 · Base del proyecto (08:27 a 08:49)
- Repositorio, `.gitignore` y andamiaje Next.js 16 + TypeScript + Tailwind 4 (`bdebe88`, `775db81`).
- CI con typecheck, lint, test y build en cada push (`02803ca`, `bbd0aeb`).
- Dominio con pruebas: totales, IVA, promociones, pagos y número de factura (`4a5121c`).
- Esquema Drizzle para Turso, migración inicial, seed de demostración y hash de contraseñas (`eb146d3`).
- Tokens de marca intercambiables (Vibe Pack), componentes base accesibles y logo (`f7625bb`).
- Fotos de producto optimizadas a WebP en Vercel Blob; `.vercelignore` (`06d40c1`, `acad991`).

## Fase 2 · Módulos obligatorios (08:36 a 09:26)
- Venta atómica, anulación que repone stock y consulta de facturas (`32e2e35`); idempotencia del cobro (`be9c533`).
- Autenticación: sesión firmada, matriz de permisos admin/cajero y login (`f2295cb`).
- Sitio público con menú y promociones desde la BD, SEO y contacto (`98ce169`).
- Punto de venta táctil con pago simulado (efectivo, tarjeta, transferencia) (`6996cf8`).
- Facturas: listado con filtros, detalle imprimible (ticket 80 mm) y anulación con motivo (`88226a6`).
- Catálogo: CRUD de productos y categorías con imágenes (`06cf15b`).
- Inventario: alerta de stock bajo, ingresos, ajustes, historial y recetas (`0002324`).
- Resumen de gestión del panel (`00d87fe`) y administración de promociones (`f264fb6`).
- Ajustes del negocio, IVA, facturación y regla de tarjeta de prueba (`2de803c`); esqueletos de carga (`a8a6cb4`).
- README de entrega (`6d3c9fc`).

## Fase 3 · Identidad visual y pruebas E2E (10:00 a 10:13)
- Base de dirección de arte: tokens, movimiento, ilustraciones y fruta de marca (`c80ea1d`).
- Rediseño de sitio, POS, panel y login con la identidad de marca (`e4e6c29`).
- Suite Playwright contra producción: venta, pagos, stock, anulación, roles y precios (`6c6120f`).

## Fase 4 · Extras del anexo (16:34 a 17:35)
- Descuento manual del pedido con tope por rol y prorrateo al centavo (`2757030`).
- Logo SVG oficial, paleta de 3 colores y logo animado (`2567a20`, `966ea5e`).
- Constructor de helado paso a paso en el POS (`ad9d1d7`).
- Rutas de API, `db:verify`, ventas por sabor, helado del día y reposición sugerida (`c2f9ecb`).
- PWA instalable (manifest, service worker sin caché de datos, offline) y ticket 80 mm con QR (`1020559`).
- Pantalla de cocina con estados del pedido (`a9483a1`); esqueleto del detalle de factura (`4e31120`).
- Fotos de producto en alta resolución desde los originales, con dos pasadas de nitidez (`eafadbc`, `60c5c4c`).
- Accesibilidad (axe sin hallazgos serios), panel responsivo de 360 a 1180 px y calidad de imagen 85 (`274da53`).
- Programa de puntos: cada 10 compras, un helado gratis (`dec2431`).

## Fase 5 · Datos demo, accesibilidad y entrega (19:51 a 20:14)
- Historial demo de ventas generado por el código de producción (`cafcec5`).
- Contraste de la insignia del programa de puntos en modo oscuro (`23f0c5d`, `ef467d0`).
- Suite E2E ampliada contra producción: constructor, descuento, QR, PWA, API, cocina, puntos y `db:verify` (`0eb9d84`).
- README con capturas reales, 755 pruebas, 30 casos E2E y URL pública única (`1c8f8bf`).
