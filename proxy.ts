import { auth } from "@/auth";

// Fast redirect for signed-out visitors. Pages and API routes also verify the
// session themselves, so this is a convenience layer, not the only guard.
export default auth((req) => {
  if (!req.auth && req.nextUrl.pathname !== "/login") {
    return Response.redirect(new URL("/login", req.nextUrl.origin));
  }
});

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)",
  ],
};
