import type { Metadata } from "next";
import { Suspense } from "react";
import { Hero } from "@/components/site/hero";
import { FlavorRibbon } from "@/components/site/flavor-ribbon";
import { About } from "@/components/site/about";
import { Promotions } from "@/components/site/promotions";
import { Menu } from "@/components/site/menu";
import { Gallery } from "@/components/site/gallery";
import { Visit } from "@/components/site/visit";
import { JsonLd } from "@/components/site/json-ld";
import { Skeleton } from "@/components/ui/skeleton";
import { siteArt } from "@/lib/site-media";

const cover = siteArt("portada");
const description =
  "Heladería, frutería y cafetería artesanal en Ibarra desde 1988. Helado de paila, copas, crepes, waffles y productos 100% naturales.";

export const metadata: Metadata = {
  title: "La Rosinelda · Heladería artesanal en Ibarra desde 1988",
  description,
  alternates: { canonical: "/" },
  openGraph: {
    title: "La Rosinelda · El placer de saborear",
    description,
    type: "website",
    locale: "es_EC",
    images: cover ? [{ url: cover.url, width: cover.width, height: cover.height, alt: cover.alt }] : undefined,
  },
  twitter: { card: "summary_large_image" },
};

function SectionSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-14" aria-hidden>
      <Skeleton className="h-8 w-64" />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-5 w-full max-w-xl" />
      ))}
    </div>
  );
}

export default function HomePage() {
  return (
    <>
      <Hero />
      <Suspense fallback={<div aria-hidden className="h-[5.6rem] bg-primary sm:h-[6.1rem]" />}>
        <FlavorRibbon />
      </Suspense>
      <Suspense fallback={<SectionSkeleton />}>
        <About />
      </Suspense>
      <Suspense fallback={null}>
        <Promotions />
      </Suspense>
      <Suspense fallback={<SectionSkeleton rows={6} />}>
        <Menu />
      </Suspense>
      <Gallery />
      <Suspense fallback={<SectionSkeleton />}>
        <Visit />
      </Suspense>
      <Suspense fallback={null}>
        <JsonLd />
      </Suspense>
    </>
  );
}
