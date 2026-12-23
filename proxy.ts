import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isAuthConfigured } from "@/lib/config";

// Pages anyone may read. Google requires the privacy policy to be public.
const PUBLIC_PATHS = [
  "/login",
  "/login/email",
  "/login/email/verify",
  "/privacy",
  "/release",
  "/support",
];

// Fast redirect for signed-out visitors. Pages and API routes also verify the
// session themselves, so this is a convenience layer, not the only guard.
const requireSession = auth((req) => {
  if (!req.auth && !PUBLIC_PATHS.includes(req.nextUrl.pathname)) {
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
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico|otf|woff2)$).*)",
  ],
};
