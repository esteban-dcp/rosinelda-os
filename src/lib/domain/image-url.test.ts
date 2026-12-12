import { describe, expect, it } from "vitest";
import { imageUrlError, IMAGE_URL_HOST_MESSAGE, IMAGE_URL_HTTPS_MESSAGE } from "./image-url";

describe("imageUrlError", () => {
  it("permite vacío y null", () => {
    expect(imageUrlError("")).toBeNull();
    expect(imageUrlError(null)).toBeNull();
    expect(imageUrlError(undefined)).toBeNull();
  });

  it("acepta https en el host de Blob y sus subdominios", () => {
    expect(imageUrlError("https://public.blob.vercel-storage.com/a.webp")).toBeNull();
    expect(imageUrlError("https://abc123.public.blob.vercel-storage.com/products/a.webp")).toBeNull();
  });

  it("rechaza http, otros hosts y hosts parecidos", () => {
    expect(imageUrlError("http://abc.public.blob.vercel-storage.com/a.webp")).toBe(IMAGE_URL_HTTPS_MESSAGE);
    expect(imageUrlError("https://evil.example/a.png")).toBe(IMAGE_URL_HOST_MESSAGE);
    expect(imageUrlError("https://public.blob.vercel-storage.com.evil.example/a.png")).toBe(IMAGE_URL_HOST_MESSAGE);
    expect(imageUrlError("https://evilpublic.blob.vercel-storage.com/a.png")).toBe(IMAGE_URL_HOST_MESSAGE);
    expect(imageUrlError("https://public.blob.vercel-storage.com@evil.example/a.png")).toBe(IMAGE_URL_HOST_MESSAGE);
  });
});
