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

/** `addedAdmins`, remembered briefly. Throws if the sheet can't be read. */
async function cachedAdmins(): Promise<Set<string>> {
  if (!cached || Date.now() - cached.at > CACHE_MS) {
    cached = { at: Date.now(), emails: new Set(addedAdmins(await listUserRows())) };
  }
  return cached.emails;
}

export async function isAdminEmail(email?: string | null): Promise<boolean> {
  const wanted = email?.toLowerCase();
  if (!wanted) return false;
  if (builtInAdmins().includes(wanted)) return true;
  if (!isDriveConfigured()) return false;
  try {
    return (await cachedAdmins()).has(wanted);
  } catch (err) {
    // Without the sheet, only the built-in admins get in.
    console.error("[admin] could not read the admin list", err);
    return false;
  }
}

/**
 * Whether `viewer`, an admin, may look inside `owner`'s MemoryBank. A user's is
 * open to admins; an admin's own is theirs alone. Throws rather than guess when
 * the admin list can't be read.
 */
export async function canSeeFiles(viewer: string, owner: string): Promise<boolean> {
  const wanted = owner.toLowerCase();
  if (wanted === viewer.toLowerCase()) return true;
  if (builtInAdmins().includes(wanted)) return false;
  return !(await cachedAdmins()).has(wanted);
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
