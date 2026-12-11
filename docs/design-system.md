# Sistema de diseño · Rosinelda OS

Todo el estilo sale de `src/styles/brand.css` (único archivo de tokens). Tailwind 4 los consume vía `@theme inline`. El movimiento compartido vive en `src/styles/motion.css`.

## Dirección de arte y movimiento
- **Metáfora: el mostrador de la heladería de barrio.** Vitrina color crema, paila de cobre, cupones pegados con cinta, postales y el sello "Desde 1988". Golosa y táctil, nunca plantilla SaaS.
- **Ritmo:** bandas que alternan crema / magenta / chocolate unidas por chorreados (`DripEdge`) y olas de crema (`WaveEdge`), sin líneas duras. Titulares grandes en Fraunces con ejes `SOFT`/`WONK` (letra blanda) y una palabra en cursiva magenta; precios con centavos volados (`Price`).
- **Motivos:** gotas que caen, bolas de helado de paila ilustradas con el color real del sabor (`ProductVisual`), fruta recortada del branding con parallax (`Fruit`), cupones inclinados, sello giratorio (`VibeSeal`).
- **Movimiento "cucharada":** se hunde al tocar y vuelve con resorte (`.press`); las cosas caen y se asientan (gotas, la bola que vuela al pedido, el contador que rebota, cifras que cuentan). Solo `transform`/`opacity`, 150–450 ms (`--dur-1..4`), curvas `--e-out` (exponencial) y `--e-spring`/`--e-bouncy` (resortes con `linear()`). Nada en bucle: lo que se mueve solo lo hace con el scroll (CSS scroll-driven, con estado estático si no hay soporte). `prefers-reduced-motion` deja todo en su estado final.

## Tokens
- Marca (Vibe Pack): `--brand-1` primario (magenta `#E81F76`), `--brand-2` secundario (celeste `#6BC4E8`), `--brand-3` acento (amarillo `#F5CE3E`).
- Derivados AA: `--primary-strong` (fondo de botón, blanco encima), `--primary-text` (texto/enlaces de marca), `--on-*`, `--surface`, `--surface-2`, `--ink`, `--ink-muted`, `--line`, `--line-strong`, `--focus-ring`.
- Estados: `--success-*`, `--warning-*`, `--error-*` (fg/bg) y `--danger-solid`.
- Neutros derivados: `--cocoa`/`--on-cocoa*` (chocolate del logo: pie de página, chorreados), `--brand-1-soft`/`--brand-2-soft`/`--brand-3-soft` (tintes que siguen al Vibe Pack), `--selection`.
- Radios `--r-*`, sombras `--sh-*` y `--sh-lift` (objeto sobre el mostrador), espaciado `--space-*`/`--tap-min`, movimiento `--motion-*`, `--dur-1..4`, `--e-out`, `--e-in`, `--e-spring`, `--e-bouncy`.
- Colores de alimento (sabores en `src/components/product-visual-data.ts`, cobre de la paila) son **datos**, no marca: no cambian con el Vibe Pack.
- Claro/oscuro: cada token se define una vez con `light-dark(claro, oscuro)`. Por defecto sigue `prefers-color-scheme`; `data-theme="light|dark"` en `<html>` lo fuerza.
- Utilidades Tailwind: `bg-primary text-on-primary`, `bg-surface`, `text-ink`, `text-muted`, `border-line`, `text-error`, `bg-brand-1`, `font-display`, `shadow-2`, `rounded-md`...
- Fuentes: Fraunces (títulos) y Source Sans 3 (texto), vía `next/font/google`; sustituyen a Harrington y Myriad Pro (propietarias, no están en el repo).

## Cambiar el Vibe Pack (3 pasos)
Buscar `VIBE-PACK:` en el repo: marca cada punto de sustitución.
1. Logo: sustituir el contenido de `src/components/brand/brand-mark.tsx` por el SVG (mismas props `size`, `variant`). El favicon/ícono (`src/app/icon.png`, `apple-icon.png`) se regenera desde el logo con sharp.
2. Paleta: editar los 3 HEX `--brand-1..3` en `brand.css` (tintes, sombras, sello, chorreados y confeti se derivan solos); ajustar `--primary-strong`/`--primary-text`/`--on-*` si hace falta, copiar `--brand-1` a `src/styles/brand-meta.ts` (meta theme-color) y correr `pnpm vitest run --pool=forks --maxWorkers=1 src/styles` (falla si algo baja de AA).
3. Micro-animación: el componente aislado es `VibeSeal` (`src/components/brand/vibe-seal.tsx`: sello circular con texto en trazo que gira con el scroll y da media vuelta al pasar el cursor; CSS en `motion.css`: `.sd-spin`, `.vp-seal-ring`). Reemplazarlo manteniendo sus props. La aparición de secciones es `Reveal` (`motion.tsx`, `--motion-*`, `.vp-reveal`).

## Componentes (`src/components/ui/`)
`cn`, `Button` (primary/secondary/ghost/danger, md/lg, `loading`, pulsación con resorte), `Field` (label + ayuda + error con aria), `Dialog` (`<dialog>` nativo que entra con `@starting-style`; `sheet` = hoja inferior en celular), `Skeleton` (brillo teñido con transform), `EmptyState` (con ilustración de paila vacía), `ErrorState`, `AnimatedNumber` (cifras que cuentan, tabular-nums), `useSlidingIndicator` (indicador deslizante de chips/navegación), `icons` (trazo 1.9 px), `celebrate` (`burst` confeti ~1 s, `flyTo` bola al pedido), `formatCents`.
Marca (`src/components/brand/`): `BrandMark`, `VibeSeal`, `Reveal`, `DripEdge`/`WaveEdge`, `Fruit`, `EmptyArt`. Producto: `ProductVisual` (`src/components/product-visual.tsx`).

## Reglas de accesibilidad
- Texto normal >= 4.5:1; bordes de controles y foco >= 3:1 (verificado en `contrast.test.ts`, claro y oscuro).
- Objetivo táctil >= 44 px (`min-h-11`).
- Foco visible siempre (`:focus-visible` global + utilidades en controles).
- El color nunca es el único portador de significado: errores con texto y `role="alert"`.
- `prefers-reduced-motion` desactiva Reveal, el brillo del Skeleton, el parallax/sello/cinta de scroll, confeti, vuelo al pedido y conteo de cifras (versión estática equivalente).
- Nada se anima en bucle: el brillo de "Cobrar" cruza una vez al pasar el cursor/enfocar; la cinta de sabores avanza solo con el scroll.
- Diálogos: `<dialog>` modal (foco atrapado, Esc, foco devuelto); botón de cierre >= 44 px.
- No usar HEX sueltos en componentes: solo tokens.
