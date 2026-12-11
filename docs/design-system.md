# Sistema de diseño · Rosinelda OS

Todo el estilo sale de `src/styles/brand.css` (único archivo de tokens). Tailwind 4 los consume vía `@theme inline`.

## Tokens
- Marca (Vibe Pack): `--brand-1` primario (magenta `#E81F76`), `--brand-2` secundario (celeste `#6BC4E8`), `--brand-3` acento (amarillo `#F5CE3E`).
- Derivados AA: `--primary-strong` (fondo de botón, blanco encima), `--primary-text` (texto/enlaces de marca), `--on-*`, `--surface`, `--surface-2`, `--ink`, `--ink-muted`, `--line`, `--line-strong`, `--focus-ring`.
- Estados: `--success-*`, `--warning-*`, `--error-*` (fg/bg) y `--danger-solid`.
- Radios `--r-*`, sombras `--sh-*`, espaciado `--space-*`/`--tap-min`, movimiento `--motion-*`.
- Claro/oscuro: cada token se define una vez con `light-dark(claro, oscuro)`. Por defecto sigue `prefers-color-scheme`; `data-theme="light|dark"` en `<html>` lo fuerza.
- Utilidades Tailwind: `bg-primary text-on-primary`, `bg-surface`, `text-ink`, `text-muted`, `border-line`, `text-error`, `bg-brand-1`, `font-display`, `shadow-2`, `rounded-md`...
- Fuentes: Fraunces (títulos) y Source Sans 3 (texto), vía `next/font/google`; sustituyen a Harrington y Myriad Pro (propietarias, no están en el repo).

## Cambiar el Vibe Pack (3 pasos)
1. Logo: sustituir el contenido de `src/components/brand/brand-mark.tsx` por el SVG (mismas props `size`, `variant`). Buscar `VIBE-PACK:`.
2. Paleta: editar los 3 HEX `--brand-1..3` en `brand.css`; ajustar `--primary-strong`/`--primary-text`/`--on-*` si hace falta y correr `pnpm vitest run --pool=forks --maxWorkers=1 src/styles` (falla si algo baja de AA).
3. Animación: ajustar `--motion-*` y `.vp-reveal` en `brand.css`, o reemplazar `Reveal` en `src/components/brand/motion.tsx` manteniendo su API.

## Componentes (`src/components/ui/`)
`cn`, `Button` (primary/secondary/ghost/danger, md/lg, `loading`), `Field` (label + ayuda + error con aria), `Dialog` (`<dialog>` nativo), `Skeleton`, `EmptyState`, `ErrorState`, `formatCents` (reexporta el dominio). Marca: `BrandMark`, `Reveal` en `src/components/brand/`.

## Reglas de accesibilidad
- Texto normal >= 4.5:1; bordes de controles y foco >= 3:1 (verificado en `contrast.test.ts`, claro y oscuro).
- Objetivo táctil >= 44 px (`min-h-11`).
- Foco visible siempre (`:focus-visible` global + utilidades en controles).
- El color nunca es el único portador de significado: errores con texto y `role="alert"`.
- `prefers-reduced-motion` desactiva Reveal y el brillo del Skeleton.
- Diálogos: `<dialog>` modal (foco atrapado, Esc, foco devuelto); botón de cierre >= 44 px.
- No usar HEX sueltos en componentes: solo tokens.
