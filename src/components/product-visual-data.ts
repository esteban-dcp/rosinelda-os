/**
 * Qué dibujar para un producto sin foto. Los colores son DATOS de alimento (el color real
 * de cada sabor), no de marca: no cambian con el Vibe Pack.
 */

export type VisualKind =
  | "scoop"
  | "cone"
  | "cone-double"
  | "wafer"
  | "syrup"
  | "sprinkles"
  | "nuts"
  | "cream"
  | "fruit"
  | "glass"
  | "coffee"
  | "water"
  | "popsicle"
  | "sundae"
  | "plate";

export interface Flavor {
  /** Color principal (helado, líquido, sirope). */
  base: string;
  /** Sombra del mismo tono. */
  shade: string;
  /** Segundo sabor (vetas), p. ej. guanábana con mora. */
  ripple?: string;
  /** Trocitos: semillas, coco rallado, nuez… */
  bits?: string;
}

export interface ProductVisualSpec {
  kind: VisualKind;
  flavor: Flavor;
  /** Bebida fría: lleva hielo. */
  ice?: boolean;
  /** Bebida con espuma o crema encima. */
  foam?: boolean;
}

const F = {
  guanabana: { base: "#f3ecf3", shade: "#cdbfdc" },
  mora: { base: "#7a2d68", shade: "#561d49", bits: "#3b1031" },
  taxo: { base: "#f6b23e", shade: "#dc8f1f" },
  coco: { base: "#f6f1e6", shade: "#ddd3bf", bits: "#b99e7c" },
  maracuya: { base: "#f7d43d", shade: "#e0b51f", bits: "#3a2a12" },
  fresa: { base: "#f592b3", shade: "#de6a92", bits: "#c23a5f" },
  chocolate: { base: "#6e4029", shade: "#4e2a19", bits: "#2e170c" },
  vainilla: { base: "#f9edc8", shade: "#e8d39b", bits: "#7a5b2e" },
  nuez: { base: "#dcbb93", shade: "#c09a6c", bits: "#8a5a32" },
  naranjilla: { base: "#f49a2c", shade: "#d97a12", bits: "#5f7a1f" },
  tomate: { base: "#e45a3b", shade: "#c03e24", bits: "#3b1a10" },
  cafe: { base: "#6b3f26", shade: "#4a2a18" },
  mocaccino: { base: "#a66f48", shade: "#80512f" },
  late: { base: "#c99c70", shade: "#a87a4f" },
  agua: { base: "#cfe8f6", shade: "#9fcbe6" },
  cono: { base: "#dba45c", shade: "#b77c34" },
  crema: { base: "#fffaf0", shade: "#eadfca" },
  neutro: { base: "#f6d9e3", shade: "#e3b3c4" },
} satisfies Record<string, Flavor>;

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Sabor por palabras clave del nombre (el primero que aparece gana). */
function flavorOf(n: string): Flavor | null {
  if (n.includes("guanabana")) return n.includes("mora") ? { ...F.guanabana, ripple: F.mora.base } : F.guanabana;
  if (n.includes("tomate")) return F.tomate;
  if (n.includes("naranjilla")) return F.naranjilla;
  if (n.includes("maracuya")) return F.maracuya;
  if (n.includes("taxo")) return F.taxo;
  if (n.includes("mora")) return F.mora;
  if (n.includes("coco")) return F.coco;
  if (n.includes("fresa")) return F.fresa;
  if (n.includes("chocolate")) return F.chocolate;
  if (n.includes("vainilla")) return F.vainilla;
  if (n.includes("nuez") || n.includes("nueces")) return F.nuez;
  return null;
}

export function productVisual(name: string, categoryKind?: string): ProductVisualSpec {
  const n = norm(name);
  const flavor = flavorOf(n);

  if (n.includes("cono")) return { kind: n.includes("doble") ? "cone-double" : "cone", flavor: F.cono };
  if (n.includes("barquillo")) return { kind: "wafer", flavor: F.cono };
  if (n.includes("sirope")) return { kind: "syrup", flavor: flavor ?? F.chocolate };
  if (n.includes("grageas")) return { kind: "sprinkles", flavor: F.crema };
  if (n.includes("nuez") && categoryKind !== "sabor") return { kind: "nuts", flavor: F.nuez };
  if (n.includes("nueces")) return { kind: "nuts", flavor: F.nuez };
  if (n.includes("chantilly") || n === "crema") return { kind: "cream", flavor: F.crema };
  if (n.includes("frutas picadas")) return { kind: "fruit", flavor: F.fresa };
  if (n.includes("agua")) return { kind: "water", flavor: F.agua };
  if (n.includes("mocaccino")) return { kind: "coffee", flavor: F.mocaccino, foam: true };
  if (/\blatt?e\b/.test(n)) return { kind: "glass", flavor: F.late, ice: true };
  if (n === "cafe" || n.startsWith("cafe ")) return { kind: "coffee", flavor: F.cafe };
  if (n.includes("granizado")) return { kind: "glass", flavor: flavor ?? (n.includes("natural") ? F.mora : F.naranjilla), ice: true };
  if (n.includes("frozen")) return { kind: "glass", flavor: flavor ?? F.fresa, foam: true };
  if (n.includes("batido")) return { kind: "glass", flavor: flavor ?? F.fresa, foam: true };
  if (n.includes("jugo")) return { kind: "glass", flavor: flavor ?? F.naranjilla };
  if (n.includes("palo")) return { kind: "popsicle", flavor: flavor ?? F.mora };

  switch (categoryKind) {
    case "sabor":
      return { kind: "scoop", flavor: flavor ?? F.vainilla };
    case "bebida":
      return { kind: "glass", flavor: flavor ?? F.naranjilla, ice: true };
    case "topping":
      return { kind: "cream", flavor: F.crema };
    case "cono":
      return { kind: "cone", flavor: F.cono };
    case "copa":
      return { kind: "sundae", flavor: flavor ?? F.fresa };
    case "otro":
      return { kind: "plate", flavor: flavor ?? F.vainilla };
  }
  return flavor ? { kind: "scoop", flavor } : { kind: "sundae", flavor: F.neutro };
}
