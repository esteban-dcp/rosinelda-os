import { put } from "@vercel/blob";
import { isSameOrigin } from "@/lib/api/same-origin";
import { authErrorResponse, assertPermission } from "@/lib/auth/guards";
import { DomainError } from "@/lib/domain/errors";
import { MAX_IMAGE_BYTES, processProductImage, type Uploader } from "@/lib/services/image-upload";

// Route handler (no server action): las acciones limitan el cuerpo a 1 MB por defecto.
// Reutiliza la validación/optimización de image-upload.ts; solo cambia la carpeta (promos/).
const blobUploader: Uploader = async (pathname, data) => {
  // El token lo lee @vercel/blob de BLOB_READ_WRITE_TOKEN; nunca se imprime ni se guarda.
  const res = await put(pathname.replace(/^products\//, "promos/"), data, {
    access: "public",
    addRandomSuffix: true,
    contentType: "image/webp",
    cacheControlMaxAge: 31536000,
  });
  return res.url;
};

export async function POST(request: Request) {
  try {
    await assertPermission("promo:edit");
  } catch (e) {
    return authErrorResponse(e);
  }

  // Defensa CSRF extra: si el navegador manda Origin, debe ser el mismo host.
  if (!isSameOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return Response.json({ error: "Origen no permitido." }, { status: 403 });
  }
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_IMAGE_BYTES + 64 * 1024) {
    return Response.json({ error: "La imagen pesa más de 6 MB." }, { status: 413 });
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return Response.json({ error: "El almacenamiento de imágenes no está configurado." }, { status: 503 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Falta el archivo." }, { status: 400 });
  const rawName = form.get("name");
  const name = typeof rawName === "string" ? rawName.slice(0, 80) : "promocion";

  try {
    const { url } = await processProductImage(new Uint8Array(await file.arrayBuffer()), name, blobUploader);
    return Response.json({ url });
  } catch (e) {
    if (e instanceof DomainError) {
      return Response.json({ error: e.message, code: e.code }, { status: e.code === "IMAGEN_GRANDE" ? 413 : 400 });
    }
    console.error("subida de imagen falló", e instanceof Error ? e.message : "error");
    return Response.json({ error: "No se pudo subir la imagen. Intente de nuevo." }, { status: 500 });
  }
}
