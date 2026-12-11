/**
 * Chispas de celebración (~1 s) para una venta cerrada: confeti propio, sin librerías.
 * Piezas con los 3 colores del Vibe Pack, animadas con Web Animations (solo transform y opacity)
 * y retiradas al terminar. Con prefers-reduced-motion no hace nada (la UI muestra el estado estático).
 * `host` debe estar dentro del <dialog> (capa superior) para quedar por encima.
 */
const COLORS = ["var(--brand-1)", "var(--brand-2)", "var(--brand-3)", "var(--primary-strong)"];

export function burst(host: HTMLElement, pieces = 30): void {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:absolute;left:50%;top:40%;width:0;height:0;pointer-events:none;z-index:5;";
  host.appendChild(layer);
  let done = 0;
  for (let i = 0; i < pieces; i++) {
    const p = document.createElement("span");
    const sprinkle = i % 3 !== 0;
    const w = sprinkle ? 10 : 8;
    const h = sprinkle ? 4 : 8;
    p.style.cssText = `position:absolute;left:${-w / 2}px;top:${-h / 2}px;width:${w}px;height:${h}px;border-radius:${sprinkle ? 2 : 99}px;background:${COLORS[i % COLORS.length]};`;
    layer.appendChild(p);
    const angle = (i / pieces) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 90 + Math.random() * 120;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist * 0.75 - 40;
    const rot = (Math.random() - 0.5) * 540;
    const anim = p.animate(
      [
        { transform: "translate(0,0) scale(0.4) rotate(0deg)", opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(1) rotate(${rot / 2}deg)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${dx * 1.15}px, ${dy + 110}px) scale(0.9) rotate(${rot}deg)`, opacity: 0 },
      ],
      { duration: 850 + Math.random() * 250, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "forwards" },
    );
    anim.onfinish = () => {
      if (++done === pieces) layer.remove();
    };
  }
}

/** Vuelo de "bola" desde un producto hasta el carrito (≈450 ms en arco). */
export function flyTo(from: HTMLElement, to: HTMLElement, color: string, imageUrl?: string | null): Promise<void> {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve();
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  if (!b.width) return Promise.resolve();
  const size = 46;
  const dot = document.createElement("div");
  dot.setAttribute("aria-hidden", "true");
  const sx = a.left + a.width / 2 - size / 2;
  const sy = a.top + a.height * 0.35 - size / 2;
  dot.style.cssText = `position:fixed;left:${sx}px;top:${sy}px;width:${size}px;height:${size}px;border-radius:999px;z-index:60;pointer-events:none;box-shadow:var(--sh-2);border:3px solid var(--surface);background:${color} center/cover no-repeat;`;
  if (imageUrl) dot.style.backgroundImage = `url("${imageUrl}")`;
  document.body.appendChild(dot);
  const dx = b.left + b.width / 2 - size / 2 - sx;
  const dy = b.top + b.height / 2 - size / 2 - sy;
  const anim = dot.animate(
    [
      { transform: "translate(0,0) scale(0.6)", opacity: 0.9 },
      { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 70}px) scale(1.05)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.35)`, opacity: 0.6 },
    ],
    { duration: 450, easing: "cubic-bezier(0.5, 0, 0.3, 1)" },
  );
  return anim.finished.then(
    () => dot.remove(),
    () => dot.remove(),
  );
}
