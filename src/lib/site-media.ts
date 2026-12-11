import manifest from "@/lib/data/photo-manifest.json";

export interface SiteArt {
  url: string;
  width: number;
  height: number;
  alt: string;
}

const site = manifest.site as Record<string, SiteArt>;
const productAlts = Object.fromEntries(
  Object.entries(manifest.products as Record<string, { alt: string }>).map(([k, v]) => [k, v.alt]),
);

/** Arte del sitio por clave del manifiesto (portada, arte-*). */
export const siteArt = (key: string): SiteArt | undefined => site[key];

/** Alt descriptivo de la foto de un producto (manifiesto) o, si no hay, su nombre. */
export const productAlt = (name: string): string => productAlts[name] ?? name;
