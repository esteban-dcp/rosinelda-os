import manifest from "@/lib/data/photo-manifest.json";

export interface Photo {
  url: string;
  alt: string;
}

const products = manifest.products as Record<string, { hero: string; card: string; alt: string }>;

/** Foto grande (1600×898) de un producto del manifiesto, para composiciones del sitio. */
export function productPhoto(name: string, size: "hero" | "card" = "hero"): Photo | undefined {
  const p = products[name];
  return p ? { url: p[size], alt: p.alt } : undefined;
}
