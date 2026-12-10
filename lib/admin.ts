import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAuthConfigured } from "@/lib/config";
import { isDriveConfigured } from "@/lib/drive";
import { listUserRows, type UserRow } from "@/lib/sheet";

/** Built-in admins. More can be listed in the ADMIN_EMAILS env var (comma separated). */
const DEFAULT_ADMINS = ["arlo@preacher.co", "jkbarlow@gmail.com"];

/** Admins fixed in the code or settings. The admin page cannot remove them. */
export function builtInAdmins(): string[] {
  const fromEnv = (process.env.ADMIN_EMAILS ?? "")
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set([...DEFAULT_ADMINS, ...fromEnv])];
}

/** Admins added from the admin page: the rows marked "Admin" in the user database. */
export function addedAdmins(rows: UserRow[]): string[] {
  return rows
    .filter((r) => r.Role?.toLowerCase() === "admin" && r.Status !== "Removed" && r.Email)
    .map((r) => r.Email.toLowerCase());
}

const CACHE_MS = 15_000;
let cached: { at: number; emails: Set<string> } | null = null;

export function clearAdminCache() {
  cached = null;
}

export async function isAdminEmail(email?: string | null): Promise<boolean> {
  const wanted = email?.toLowerCase();
  if (!wanted) return false;
  if (builtInAdmins().includes(wanted)) return true;
  if (!isDriveConfigured()) return false;
  if (!cached || Date.now() - cached.at > CACHE_MS) {
    try {
      cached = { at: Date.now(), emails: new Set(addedAdmins(await listUserRows())) };
    } catch (err) {
      // Without the sheet, only the built-in admins get in.
      console.error("[admin] could not read the admin list", err);
      return false;
    }
  }
  return cached.emails.has(wanted);
}

/** The signed-in admin's email, or null if signed out / not an admin. */
export async function requireAdmin(): Promise<string | null> {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  return email && (await isAdminEmail(email)) ? email : null;
}

/** For admin pages: the admin's email, or a redirect away. */
export async function requireAdminPage(): Promise<string> {
  if (!isAuthConfigured()) redirect("/login");
  const session = await auth();
  if (!session?.user?.email) redirect("/login");
  const email = await requireAdmin();
  if (!email) redirect("/");
  return email;
}
