import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { detectImageType, IMAGE_WIDTH, MAX_IMAGE_BYTES, processProductImage, slugify, validateImage } from "./image-upload";

const make = (fmt: "jpeg" | "png" | "webp", w = 1600, h = 1200) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 30, b: 90 } } })[fmt]().toBuffer();

describe("image-upload", () => {
  it("detecta el tipo real por firma, no por extensión", async () => {
    expect(detectImageType(await make("jpeg"))).toBe("jpeg");
    expect(detectImageType(await make("png"))).toBe("png");
    expect(detectImageType(await make("webp"))).toBe("webp");
    expect(detectImageType(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(detectImageType(new TextEncoder().encode("GIF89a......"))).toBeNull();
  });

  it("rechaza vacío, demasiado grande y tipos no soportados", () => {
    expect(() => validateImage(new Uint8Array())).toThrow(/vacío/);
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set([0xff, 0xd8, 0xff]);
    expect(() => validateImage(big)).toThrow(/6 MB/);
    expect(() => validateImage(new TextEncoder().encode("hola mundo, no soy una imagen"))).toThrow(/JPEG, PNG o WebP/);
  });

  it("optimiza a WebP de 800 px, sin ampliar imágenes pequeñas, y sube con ruta products/<slug>-<ts>.webp", async () => {
    const calls: { pathname: string; data: Buffer }[] = [];
    const upload = async (pathname: string, data: Buffer) => {
      calls.push({ pathname, data });
      return `https://blob.test/${pathname}`;
    };
    const r = await processProductImage(await make("jpeg"), "Copa Fresa Áurea!", upload, () => 123);
    expect(r.url).toBe("https://blob.test/products/copa-fresa-aurea-123.webp");
    const meta = await sharp(calls[0].data).metadata();
    expect(meta).toMatchObject({ format: "webp", width: IMAGE_WIDTH, height: 600 });

    const small = await processProductImage(await make("png", 300, 200), "x", upload, () => 1);
    expect((await sharp(calls[1].data).metadata()).width).toBe(300);
    expect(small.pathname).toBe("products/x-1.webp");
  });

  it("aplica la rotación EXIF", async () => {
    const rotated = await sharp({ create: { width: 1000, height: 400, channels: 3, background: "#fff" } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    let out!: Buffer;
    await processProductImage(rotated, "r", async (_p, d) => ((out = d), "u"), () => 1);
    const m = await sharp(out).metadata();
    expect(m.height).toBeGreaterThan(m.width!); // 6 = girada 90°: queda vertical
  });

  it("imagen corrupta con firma válida falla con mensaje claro y no sube", async () => {
    let uploaded = false;
    const bad = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3, 4, 5]);
    await expect(processProductImage(bad, "x", async () => ((uploaded = true), "u"))).rejects.toMatchObject({ code: "IMAGEN_CORRUPTA" });
    expect(uploaded).toBe(false);
  });

  it("slugify", () => {
    expect(slugify("  Piña Colada & Co. ")).toBe("pina-colada-co");
    expect(slugify("¡¡")).toBe("producto");
  });
});
