/** Enlaces derivados de `settings` (manejo de @usuario o URL completa, mapas, teléfono). */
const socialUrl = (value: string, base: string): string | null => {
  const v = value.trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  return `${base}${v.replace(/^@/, "")}`;
};

export const instagramUrl = (v: string) => socialUrl(v, "https://www.instagram.com/");
export const facebookUrl = (v: string) => socialUrl(v, "https://www.facebook.com/");
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
export const mapsUrl = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

/** Ubicación del local (OpenStreetMap, sin claves). */
export const SHOP_COORDS = { lat: 0.342831, lon: -78.1209187 } as const;
export const osmEmbedUrl = () => {
  const { lat, lon } = SHOP_COORDS;
  const bbox = [lon - 0.004, lat - 0.0028, lon + 0.004, lat + 0.0028].join("%2C");
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat}%2C${lon}`;
};
export const osmLargeUrl = () =>
  `https://www.openstreetmap.org/?mlat=${SHOP_COORDS.lat}&mlon=${SHOP_COORDS.lon}#map=17/${SHOP_COORDS.lat}/${SHOP_COORDS.lon}`;
