import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isAuthConfigured } from "@/lib/config";

// Fast redirect for signed-out visitors. Pages and API routes also verify the
// session themselves, so this is a convenience layer, not the only guard.
const requireSession = auth((req) => {
  if (!req.auth && req.nextUrl.pathname !== "/login") {
    return Response.redirect(new URL("/login", req.nextUrl.origin));
  }
});

export default function proxy(...args: Parameters<typeof requireSession>) {
  // Auth.js throws on every request when its env vars are missing. Let the
  // request through so /login can explain what is missing instead of a 500.
  if (!isAuthConfigured()) return NextResponse.next();
  return requireSession(...args);
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)",
  ],
};
