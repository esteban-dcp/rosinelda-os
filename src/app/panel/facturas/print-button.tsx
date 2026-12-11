"use client";
import { Button } from "@/components/ui/button";

type Format = "a4" | "ticket";

/** Imprime en A4 (por defecto) o como ticket de 80 mm; el formato se limpia al cerrar el diálogo. */
function printAs(format: Format) {
  const root = document.documentElement;
  let page: HTMLStyleElement | null = null;
  if (format === "ticket") {
    root.dataset.print = "ticket";
    page = document.createElement("style");
    // Chrome no acepta "80mm auto": alto de rollo fijo; los drivers térmicos recortan el blanco final.
    page.textContent = "@page { size: 80mm 297mm; margin: 3mm; }";
    document.body.appendChild(page); // tras el @page A4 del documento, para que gane
  }
  const cleanup = () => {
    delete root.dataset.print;
    page?.remove();
  };
  window.addEventListener("afterprint", cleanup, { once: true });
  window.print();
}

export function PrintButton() {
  return (
    <>
      <Button variant="secondary" onClick={() => printAs("a4")} icon={<span aria-hidden>🖨</span>}>
        Imprimir A4
      </Button>
      <Button variant="secondary" onClick={() => printAs("ticket")}>
        Imprimir ticket 80 mm
      </Button>
    </>
  );
}
