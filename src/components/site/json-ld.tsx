import { getPublicSettings } from "@/lib/services/public-site-data";
import { facebookUrl, instagramUrl } from "@/lib/site-links";
import { SHOP_COORDS } from "@/lib/site-links";
import { siteArt } from "@/lib/site-media";
import { siteUrl } from "@/lib/site-url";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const LETTERS = "LMXJVSD";

/** Interpreta horarios tipo "L–D 9:00–19:00"; si no encaja, se omite. */
function openingHours(text: string) {
  const m = /^([LMXJVSD])\s*[–-]\s*([LMXJVSD])\s+(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})$/.exec(text.trim());
  if (!m) return undefined;
  const from = LETTERS.indexOf(m[1]);
  const to = LETTERS.indexOf(m[2]);
  const days: string[] = [];
  for (let i = from; ; i = (i + 1) % 7) {
    days.push(DAYS[i]);
    if (i === to) break;
  }
  return [{ "@type": "OpeningHoursSpecification", dayOfWeek: days, opens: m[3].padStart(5, "0"), closes: m[4].padStart(5, "0") }];
}

export async function JsonLd() {
  const s = await getPublicSettings();
  const cover = siteArt("portada");
  const data = {
    "@context": "https://schema.org",
    "@type": "IceCreamShop",
    name: s.businessName,
    url: siteUrl(),
    image: cover?.url,
    foundingDate: s.since,
    servesCuisine: "Helados artesanales",
    telephone: s.phone || undefined,
    email: s.email || undefined,
    address: s.address
      ? { "@type": "PostalAddress", streetAddress: s.address, addressLocality: "Ibarra", addressCountry: "EC" }
      : undefined,
    geo: { "@type": "GeoCoordinates", latitude: SHOP_COORDS.lat, longitude: SHOP_COORDS.lon },
    openingHoursSpecification: openingHours(s.hours),
    sameAs: [instagramUrl(s.instagram), facebookUrl(s.facebook)].filter(Boolean),
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
