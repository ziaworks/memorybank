import "server-only";
import { auth } from "@/auth";

/** Built-in admins. More can be added with the ADMIN_EMAILS env var (comma separated). */
const DEFAULT_ADMINS = ["arlo@preacher.co", "jkbarlow@gmail.com"];

export function adminEmails(): string[] {
  const fromEnv = (process.env.ADMIN_EMAILS ?? "")
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set([...DEFAULT_ADMINS, ...fromEnv])];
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
