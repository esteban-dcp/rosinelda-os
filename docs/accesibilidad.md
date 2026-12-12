# Accesibilidad y diseño responsivo

Cómo se mide, qué se encontró y qué se corrigió. Medición del 11-dic-2026.

## Cómo se mide

| Qué | Herramienta | Cómo ejecutarlo |
|---|---|---|
| Reglas WCAG 2.0/2.1/2.2 A y AA | axe-core 4.14 (`@axe-core/playwright`) en `e2e/a11y.spec.ts` | `npx playwright test e2e/a11y.spec.ts` (producción por defecto; `E2E_BASE_URL=http://localhost:3000` para local). Solo lectura: no crea ventas ni modifica datos. Falla con violaciones `serious`/`critical`; lista `moderate`/`minor`. |
| Rendimiento, accesibilidad, buenas prácticas, SEO | Lighthouse 13 (emulación móvil con throttling por defecto, y `--preset=desktop`) | `pnpm dlx lighthouse <url> --chrome-path=<chrome>` |
| Instalabilidad PWA | CDP `Page.getInstallabilityErrors` y `Page.getAppManifest` (Lighthouse 13 ya no tiene categoría PWA) | Script de Playwright puntual |
| Contraste de tokens | `src/styles/contrast.test.ts` (Vitest) | `pnpm vitest run src/styles/contrast.test.ts` |
| Móvil/tablet del panel | Capturas de Playwright a 360×740, 390×844, 820×1180 y 1180×820 sobre un build local con base de prueba, revisadas a mano, más medición por script de desborde horizontal (`scrollWidth > innerWidth`) y de objetivos táctiles < 44 px | Manual (no versionado) |

Cobertura de axe: sitio (`/`), `/login`, 404 y `/offline` en claro y oscuro a 390 y 1440 px; panel como administrador y como cajero (`/panel`, POS, facturas y detalle de una factura, catálogo, inventario, promociones y, solo admin, ajustes) en claro a 390 y 1440 px y en oscuro a 1440 px. El tema se fuerza con `data-theme` y `prefers-color-scheme`.

## Resultados

### axe (serious/critical)

| Pantalla | Producción (antes) | Después (build local) |
|---|---|---|
| `/` (todas las variantes) | 2 en claro (`listitem`, `scrollable-region-focusable`), 3 en oscuro (+ `color-contrast` 4,28:1) | 0 |
| `/login`, 404, `/offline` | 0 | 0 |
| `/panel`, facturas, detalle, catálogo, inventario, ajustes | 0 | 0 |
| `/panel/pos` | 1 (`label-content-name-mismatch` en productos agotados) | 0 |
| `/panel/promociones` | 1 en claro (`color-contrast` 4,17:1 en promociones inactivas) | 0 |

Sin violaciones `moderate`/`minor` en ninguna pantalla.

### Lighthouse (producción)

| Página | Rend. | Acces. | B. prácticas | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|
| `/` móvil | 98 | 96 → 100 local | 100 | 100 | 2,2 s | 0 | 80 ms |
| `/` móvil (final, con 146 ventas cargadas y la máquina de medición con carga alta) | 93 | 100 | 100 | 100 | 2,8 s | 0,002 | 180 ms |
| `/` escritorio | 100 | 96 → 100 local | 100 | 100 | 0,4 s | 0 | 0 ms |
| `/login` móvil | 100 | 100 | 100 | 63 | 1,1 s | 0 | 70 ms |
| `/login` escritorio | 100 | 100 | 100 | 63 | 0,3 s | 0 | 0 ms |

El SEO de `/login` es bajo a propósito: lleva `noindex` (no debe aparecer en buscadores). PWA: manifiesto sin errores, sin errores de instalabilidad y service worker registrado.

**Axe tras la carga final de la demo (producción):** 10 de 10 pasadas sin violaciones serias ni críticas (`e2e/a11y.spec.ts`, claro/oscuro, celular y escritorio, sitio y panel). La fila "final" de Lighthouse se midió con la máquina local bajo carga (promedio 7–10), por eso el rendimiento es menor que la medición anterior; la puntuación de accesibilidad es 100.

### Móvil y tablet del panel

| Problema | Dónde | Corrección |
|---|---|---|
| Tablas de insumos e historial desbordaban 112 px y 42 px a 820 px (la barra lateral deja ~500 px de contenido) | Inventario | Tablas y tarjetas se eligen con *container queries* (`@container` + `@3xl:`) según el ancho real del contenido, no del viewport; también en sugerencia de reposición y facturas |
| Cantidades partidas en dos líneas ("19.970 / g") | Inventario | `whitespace-nowrap` en las cifras |
| El buscador del POS quedaba debajo del panel "Pedido" a 1180×820 | POS | El grupo del encabezado se encoge (`min-w-0`) |
| La barra "Ver pedido" tapaba la barra lateral en tablet vertical | POS | Empieza después de la barra lateral (`md:left-64`) |
| "Porcentaje (%)" en dos líneas a 360 px | Descuento del POS | Segmentos sin salto de línea y con menos relleno |
| Etiquetas del eje de "Ventas por hora" de ~6 px en celular (texto SVG escalado) | Resumen | Etiquetas en HTML a 12 px |
| Enlace "Ver inventario" de 22 px de alto | Resumen | `min-h-11` (44 px) |
| Casillas que se encogían a 13 px de ancho junto a textos largos | Diálogos de producto y promoción | `shrink-0` (el objetivo es toda la etiqueta, ≥ 44 px) |

Sin desborde horizontal en ninguna pantalla ni tamaño tras las correcciones. Los diálogos (armar helado, producto, promoción, pedido) caben y tienen scroll interno.

## Decisiones

- **Contraste por tokens:** los textos sobre los tintes amarillos usan `text-ink`; nunca se baja la opacidad de una tarjeta con texto (las promociones inactivas se distinguen con borde discontinuo y su insignia de estado).
- **Regiones desplazables** (cinta de sabores, galería en celular): reciben foco (`tabIndex=0`), tienen nombre y anillo de foco visible, para poder desplazarlas con el teclado.
- **Filtro de la carta:** lista con nombre (`aria-label`) y botones `aria-pressed`, en lugar de `role="group"` sobre `<ul>` (que invalidaba los `<li>`).
- **Productos del POS:** el texto visible sigue el orden del nombre accesible ("Agregar Mora, $1,20, Agotado"); la insignia va después del precio en el DOM (visualmente sigue arriba a la izquierda).

## Limitaciones conocidas

- axe detecta alrededor de un tercio de los problemas WCAG; el orden de foco, los anuncios de lectores de pantalla y la operación solo con teclado se revisaron a mano, no con un lector de pantalla real en todos los flujos.
- Los radios y casillas nativos miden 16–20 px; el objetivo táctil es la etiqueta completa (≥ 44 px).
- El rendimiento medido sobre un build local (90 en móvil) es orientativo: no hay CDN ni caché de imágenes de Vercel.
- La barra inferior del panel en celular se desplaza de lado cuando hay más de 5 secciones; el degradado a la derecha indica que hay más.
