import "server-only";
import { auth } from "@/auth";

/** Admin emails come from ADMIN_EMAILS (comma or space separated). */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email?: string | null): boolean {
  return Boolean(email) && adminEmails().includes(email!.toLowerCase());
}

/** The signed-in admin's email, or null if signed out / not an admin. */
export async function requireAdmin(): Promise<string | null> {
  const session = await auth();
  const email = session?.user?.email;
  return email && isAdminEmail(email) ? email.toLowerCase() : null;
}
