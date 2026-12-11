import { NextResponse, type NextRequest } from "next/server";

// Comprobación optimista (solo existencia de cookie). NO sustituye a los guards de servidor
// (requirePermission / assertPermission), que verifican firma, usuario activo y rol.
export function proxy(request: NextRequest) {
  if (!request.cookies.has("rs_session")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/panel", "/panel/:path*"],
};
