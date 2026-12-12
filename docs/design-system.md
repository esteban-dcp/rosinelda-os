# Sistema de diseño · Rosinelda OS

Todo el estilo sale de `src/styles/brand.css` (único archivo de tokens). Tailwind 4 los consume vía `@theme inline`. El movimiento compartido vive en `src/styles/motion.css`.

## Dirección de arte y movimiento
- **Metáfora: el mostrador de la heladería de barrio.** Vitrina color crema, paila de cobre, cupones pegados con cinta, postales y el sello "Desde 1988". Golosa y táctil, nunca plantilla SaaS.
- **Ritmo:** bandas que alternan crema / rojo / celeste / café unidas por chorreados (`DripEdge`) y olas de crema (`WaveEdge`), sin líneas duras. Titulares grandes en Open Sans ExtraBold con tracking cerrado y una palabra en cursiva roja; precios con centavos volados (`Price`).
- **Motivos:** el logo sobre un "plato" blanco con aro amarillo o celeste, gotas que caen, discos de color del Vibe Pack, bolas de helado de paila ilustradas con el color real del sabor (`ProductVisual`), fruta recortada con parallax (`Fruit`), cupones amarillos inclinados, sello "desde 1988" giratorio (`VibeSeal`).
- **Movimiento "cucharada":** se hunde al tocar y vuelve con resorte (`.press`); las cosas caen y se asientan (gotas, la bola que vuela al pedido, el contador que rebota, cifras que cuentan). Solo `transform`/`opacity`, 150–450 ms (`--dur-1..4`), curvas `--e-out` (exponencial) y `--e-spring`/`--e-bouncy` (resortes con `linear()`). Nada en bucle: lo que se mueve solo lo hace con el scroll (CSS scroll-driven, con estado estático si no hay soporte). `prefers-reduced-motion` deja todo en su estado final.

## Vibe Pack (identidad oficial)
Fuente: `docs/given-refs/vibe-pack/` (logo vectorial, guía visual y Myriad Pro Bold; carpeta fuera de git).

**Los 3 colores del Vibe Pack: Rojo `#BB1F34` · Amarillo `#FBD356` · Celeste `#7DCBE3`.** Son `--brand-1`, `--brand-3` y `--brand-2` en `brand.css`. Los cafés, el beige y el blanco son neutros del logo para texto y superficies.

| Color | HEX | Token | Uso |
|---|---|---|---|
| Rojo | `#BB1F34` | `--brand-1`, `--primary-strong`, `--primary-text` (claro) | Botones, CTA y acentos fuertes. Texto blanco encima (6,2:1). |
| Amarillo | `#FBD356` | `--brand-3`, `--accent` | Resaltes y promociones (cupones). Texto **café** encima (7,2:1), nunca blanco. |
| Celeste | `#7DCBE3` | `--brand-2`, `--secondary` | Fondos y detalles frescos (promos, mapa, subrayados). Texto **café** encima (5,7:1), nunca blanco. |
| Café principal | `#61340E` | `--rosi-cafe`, `--ink` (claro), `--cocoa` (claro) | Títulos, texto, pie de página y chorreados. |
| Café claro | `#875C38` | `--rosi-cafe-claro`, `--ink-muted` (claro) | Detalles y texto secundario (5,7:1 sobre crema). |
| Beige | `#D9C090` | `--rosi-beige`, `--ink-muted` (oscuro) | Fondos suaves, tarjetas, texto secundario en oscuro. |
| Blanco | `#FFFFFF` | `--rosi-blanco` (`bg-plate`) | Fondo del logo ("plato"); las superficies usan un crema muy suave derivado (`#FFFCF6`, `#F8F0E1`). |

- **Modo oscuro:** café muy oscuro derivado del logo (`#1A0E06` / `#2B1A0D`), texto crema `#FFF4E3`, secundario beige, rojo de texto aclarado `#FF8F96`. El logo siempre va sobre su plato blanco (sus letras son café).
- **Fuente:** Myriad Pro (oficial, entregada por la marca; solo el peso Bold, `src/app/fonts/MyriadPro-Bold.otf` vía `next/font/local`) en títulos, menú, botones y todo texto en negrita. El texto corrido (peso normal) y la cursiva usan Open Sans (respaldo oficial de la guía) vía `next/font/google`, porque Myriad Bold no tiene pesos ligeros ni cursiva. El acento editorial es Open Sans cursiva ExtraBold. El nombre "Rosinelda" es imagen del logo: nunca se escribe como wordmark de texto.
- **Logo:** `public/brand/logo.svg` (completo, 2272×2364, 37 trazos) y `public/brand/emblem.svg` (solo helado + banda "desde 1988", para ≤ 64 px: cabecera, panel, favicon). `BrandMark` lo muestra como `<img>` (cacheable); `LogoSvg` lo dibuja inline para animarlo.
- **Micro-animación protagonista:** `LogoReveal` (`src/components/brand/logo-reveal.tsx`). El logo se arma al cargar: los trazos suben y se asientan por grupos de color (nombre → base → beige → café → amarillo → rojo → banda → lema) con opacity + transform y resorte `linear()`, en ≤ 1,2 s (`--logo-duration`, `--logo-stagger`); después queda estático. Al pasar el cursor o tocar el logo de la cabecera (o el del hero) se vuelve a armar, más suave. Se ve en el hero del sitio y en el login. Con `prefers-reduced-motion` el logo aparece estático.

## Tokens
- Marca: `--brand-1..3` (arriba) y neutros del logo `--rosi-*` (constantes en claro y oscuro).
- Derivados AA: `--primary-strong` (fondo de botón, blanco encima), `--primary-text` (texto/enlaces de marca), `--on-*` (café sobre amarillo/celeste), `--surface`, `--surface-2`, `--ink`, `--ink-muted`, `--line`, `--line-strong`, `--focus-ring` (celeste profundo).
- Estados: `--success-*`, `--warning-*`, `--error-*` (fg/bg) y `--danger-solid`.
- Neutros derivados: `--cocoa`/`--on-cocoa*` (café del logo: pie de página, chorreados), `--brand-1-soft`/`--brand-2-soft`/`--brand-3-soft` (tintes que siguen al Vibe Pack), `--selection`.
- Radios `--r-*`, sombras `--sh-*` y `--sh-lift` (tintadas de café), espaciado `--space-*`/`--tap-min`, movimiento `--logo-*`, `--motion-*`, `--dur-1..4`, `--e-out`, `--e-in`, `--e-spring`, `--e-bouncy`.
- Colores de alimento (sabores en `src/components/product-visual-data.ts`, cobre de la paila, cono del 404) son **datos**, no marca: no cambian con el Vibe Pack.
- Claro/oscuro: cada token se define una vez con `light-dark(claro, oscuro)`. Por defecto sigue `prefers-color-scheme`; `data-theme="light|dark"` en `<html>` lo fuerza.
- Utilidades Tailwind: `bg-primary text-on-primary`, `bg-accent text-on-accent`, `bg-brand-2-soft`, `bg-plate`, `bg-surface`, `text-ink`, `text-muted`, `border-line`, `text-error`, `font-display`, `shadow-2`, `rounded-md`...

## Cambiar el Vibe Pack
Buscar `VIBE-PACK:` en el repo: marca cada punto de sustitución.
1. **Logo:** `pnpm dlx svgo@3 --config scripts/svgo.logo.mjs -i <logo.svg> -o public/brand/logo.svg` y luego `node scripts/logo-assets.mjs`, que regenera `emblem.svg`, `src/app/icon.svg`, `apple-icon.png`, `opengraph-image.png` y `src/components/brand/logo-paths.ts` (trazos + grupo de aparición). Si el logo nuevo usa otros colores, añadirlos al mapa `TONE` del script y como tokens `--rosi-*`; si el helado está en otro sitio, ajustar `EMBLEM_ZONE`.
2. **Paleta:** editar los HEX de `--brand-1..3` (y `--rosi-*`) en `brand.css`; ajustar `--primary-strong`/`--primary-text`/`--on-*` si hace falta, copiar `--brand-1` a `src/styles/brand-meta.ts` (meta theme-color) y correr `pnpm vitest run --pool=forks --maxWorkers=1 src/styles` (falla si algo baja de AA).
3. **Micro-animación:** reemplazar `LogoReveal` manteniendo sus props (`variant`, `playOnLoad`, `title`, `className`), o cambiar los keyframes `vp-logo-in` / `vp-logo-again-*` en `motion.css`. La reproducción al pasar el cursor está en `logo-replay.tsx`. La aparición de secciones es `Reveal` (`motion.tsx`, `--motion-*`, `.vp-reveal`).
4. **Fuente:** cambiar la familia en `src/app/layout.tsx` y `--font-display`/`--font-brand`/`--font-sans` en `brand.css`. Si llegan más pesos de Myriad Pro, añadirlos al `localFont` y retirar la regla de `globals.css` que limita Myriad a lo que va en negrita.

## Componentes (`src/components/ui/`)
`cn`, `Button` (primary/secondary/ghost/danger, md/lg, `loading`, pulsación con resorte), `Field` (label + ayuda + error con aria), `Dialog` (`<dialog>` nativo que entra con `@starting-style`; `sheet` = hoja inferior en celular), `Skeleton` (brillo teñido con transform), `EmptyState` (con ilustración de paila vacía), `ErrorState`, `AnimatedNumber` (cifras que cuentan, tabular-nums), `useSlidingIndicator` (indicador deslizante de chips/navegación), `icons` (trazo 1.9 px), `celebrate` (`burst` confeti ~1 s, `flyTo` bola al pedido), `formatCents`.
Marca (`src/components/brand/`): `BrandMark`, `LogoSvg`, `LogoReveal`, `VibeSeal`, `Reveal`, `DripEdge`/`WaveEdge`, `Fruit`, `EmptyArt`. Producto: `ProductVisual` (`src/components/product-visual.tsx`).

## Reglas de accesibilidad
- Texto normal >= 4.5:1; bordes de controles, foco, CTA y texto grande >= 3:1 (verificado en `contrast.test.ts`, claro y oscuro). Texto café sobre amarillo y celeste, nunca blanco.
- Objetivo táctil >= 44 px (`min-h-11`).
- Foco visible siempre (`:focus-visible` global + utilidades en controles).
- El color nunca es el único portador de significado: errores con texto y `role="alert"`.
- `prefers-reduced-motion` desactiva el armado del logo, Reveal, el brillo del Skeleton, el parallax/sello/cinta de scroll, confeti, vuelo al pedido y conteo de cifras (versión estática equivalente).
- Nada se anima en bucle: el brillo de "Cobrar" cruza una vez al pasar el cursor/enfocar; la cinta de sabores avanza solo con el scroll.
- Diálogos: `<dialog>` modal (foco atrapado, Esc, foco devuelto); botón de cierre >= 44 px.
- No usar HEX sueltos en componentes: solo tokens.
