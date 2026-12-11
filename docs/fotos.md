# Fotos del sitio: cómo se mejoraron y cómo repetirlo

## Diagnóstico
Los originales del cliente son grandes (productos 6000x3368, artes 4500x5625, portada 3417x1300), pero el Blob tenía
versiones de 800 px (tarjeta, WebP q78, ~25 KB) y 1600 px (hero, ~70 KB). Las tarjetas y el hero muestran la foto 16:9
recortada con `object-cover` en cajas 4:3 / arco, así que el navegador necesitaba más píxeles de los que había (el hero
con `scale-1.35` pedía ~2300 px) y, encima, Next re-comprimía a `quality` 75. Resultado: fotos blandas.
Como los originales tienen más píxeles de los necesarios, **no hace falta super-resolución**: se reduce con Lanczos desde
el original, que conserva el detalle real.

## Pipeline (`scripts/enhance-photos.ts`)
1. Original -> `rotate()` -> Lanczos3 a: tarjeta 1280 px, hero 2400 px, portada 2400, artes 1400 (lado máx. 2400).
2. Unsharp suave: `sharpen({ sigma: 1.1, m1: 1.5, m2: 0.9 })` (sin halos visibles).
3. WebP calidad 86, effort 6; si pesa más de 350 KB baja la calidad (mín. 74) y luego el tamaño.
4. Sin recorte (se conserva la relación de aspecto). Sin retoque de color: las fotos no están apagadas.
5. Nombres nuevos `-hd2` (`products/<slug>-card-hd.webp`, `-hero-hd.webp`, `site/<clave>-<ancho>-hd.webp`); no pisa los blobs viejos.

IA opcional: si `REALESRGAN_DIR` apunta a la release de [xinntao/Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN/releases/tag/v0.2.5.0)
(`realesrgan-ncnn-vulkan-20220424-ubuntu.zip`, licencia BSD-3, modelo `realesrgan-x4plus`, teselas de 256, GPU por Vulkan),
el script la aplica solo si el original es más pequeño que el destino (o con `--ai-force`), mezclando `--ai-mix` (def. 0,7)
con la versión Lanczos. Con los originales actuales nunca se activa. Prueba hecha: x4plus sobre el blob viejo de 1600 px
da un aspecto plástico y no recupera textura (granos del helado, semillas de fresa, rallado) que sí aparece al reducir el
original. El binario y los modelos NO van al repo.

## Resultados (medias; nitidez = varianza del Laplaciano en gris a 1000 px de ancho)
| grupo | n | antes: peso / nitidez | ahora: peso / nitidez |
|---|---|---|---|
| tarjetas | 20 | 25 KB / 88 | 90 KB / 217 |
| hero | 20 | 72 KB / 145 | 273 KB / 228 |
| portada + artes | 6 | 129 KB / 391 | 280 KB / 575 |

## Código que depende de esto
`next.config.ts` declara `images.qualities: [75, 85]` y los `<Image>` de fotos usan `quality={85}` con `sizes` que
cuentan el recorte `object-cover` (hero 1170 px, tarjetas 135vw en móvil).

## Repetir
```bash
export ENHANCE_WORK=/tmp/rosinelda-enhance            # salida
pnpm tsx scripts/enhance-photos.ts inventory          # originales + nitidez
pnpm tsx scripts/enhance-photos.ts baseline           # lo que hay hoy en el manifiesto
pnpm tsx scripts/enhance-photos.ts build [--only "Copa Mix,portada"]
pnpm tsx scripts/enhance-photos.ts upload             # sube a Blob y reescribe photo-manifest.json
pnpm tsx scripts/apply-photos.ts                      # products.image_url (solo UPDATE) en la BD de .env.local
```
Los originales (`docs/given-refs/`) están ignorados por git.
