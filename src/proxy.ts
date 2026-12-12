import { NextResponse, type NextRequest } from "next/server";
import { verifyVerifyToken } from "@/lib/domain/verify-token";

// Rutas públicas (sin sesión) que nunca deben cachearse ni indexarse: verificación del QR y pantalla de turnos.
const PUBLIC_NO_STORE = /^\/(verificar(\/|$)|turnos\/?$)/;

function noStore(res: NextResponse): NextResponse {
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

/** Token de /verificar/<token> con firma válida (sin tocar la BD); si falta SESSION_SECRET deja pasar (la página fallará a la vista). */
function hasValidToken(pathname: string): boolean {
  const token = pathname.split("/")[2];
  if (!token) return false;
  try {
    return verifyVerifyToken(decodeURIComponent(token)) !== null;
  } catch (e) {
    return e instanceof Error && /SESSION_SECRET/.test(e.message);
  }
}

// Comprobación optimista (solo existencia de cookie). NO sustituye a los guards de servidor
// (requirePermission / assertPermission), que verifican firma, usuario activo y rol.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_NO_STORE.test(pathname)) {
    // Un token con firma inválida responde un 404 REAL (la página, al hacer streaming, ya no podría cambiar el
    // estado): se reescribe a /verificar (página estática que hace notFound()), que muestra el mismo 404 general
    // del sitio que la página con notFound() cuando la factura no existe (no se revela cuál falló).
    if (pathname.startsWith("/verificar") && !hasValidToken(pathname)) {
      return noStore(NextResponse.rewrite(new URL("/verificar", request.url)));
    }
    return noStore(NextResponse.next());
  }
  if (!request.cookies.has("rs_session")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/panel", "/panel/:path*", "/verificar", "/verificar/:path*", "/turnos"],
};
