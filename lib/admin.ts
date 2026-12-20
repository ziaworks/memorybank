import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAuthConfigured } from "@/lib/config";
import { isDriveConfigured } from "@/lib/drive";
import { canonicalEmail, sameEmail } from "@/lib/email";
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

/** Whether `email` is one of the built-in admins, however a Gmail address is spelled. */
export function isBuiltInAdmin(email?: string | null): boolean {
  return builtInAdmins().some((admin) => sameEmail(admin, email));
}

/** Admins added from the admin page: the rows marked "Admin" in the user database. */
export function addedAdmins(rows: UserRow[]): string[] {
  return rows
    .filter((r) => r.Role?.toLowerCase() === "admin" && r.Status !== "Removed" && r.Email)
    .map((r) => r.Email.toLowerCase());
}

/** People added as viewers: they see what admins see, and can't change anything. */
export function addedViewers(rows: UserRow[]): string[] {
  return rows
    .filter((r) => r.Role?.toLowerCase() === "viewer" && r.Status !== "Removed" && r.Email)
    .map((r) => r.Email.toLowerCase());
}

const CACHE_MS = 15_000;
// The sets hold canonical addresses, so any spelling of a Gmail address is found.
let cached: {
  at: number;
  admins: Set<string>;
  viewers: Set<string>;
  adminList: string[];
} | null = null;

export function clearAdminCache() {
  cached = null;
}

/** Added admins and viewers, remembered briefly. Throws if the sheet can't be read. */
async function cachedRoles() {
  if (!cached || Date.now() - cached.at > CACHE_MS) {
    const rows = await listUserRows();
    cached = {
      at: Date.now(),
      admins: new Set(addedAdmins(rows).map(canonicalEmail)),
      viewers: new Set(addedViewers(rows).map(canonicalEmail)),
      adminList: addedAdmins(rows),
    };
  }
  return cached;
}

export async function isAdminEmail(email?: string | null): Promise<boolean> {
  const wanted = email?.toLowerCase();
  if (!wanted) return false;
  if (isBuiltInAdmin(wanted)) return true;
  if (!isDriveConfigured()) return false;
  try {
    return (await cachedRoles()).admins.has(canonicalEmail(wanted));
  } catch (err) {
    // Without the sheet, only the built-in admins get in.
    console.error("[admin] could not read the admin list", err);
    return false;
  }
}

export async function isViewerEmail(email?: string | null): Promise<boolean> {
  const wanted = email?.toLowerCase();
  if (!wanted || isBuiltInAdmin(wanted) || !isDriveConfigured()) return false;
  try {
    const roles = await cachedRoles();
    const key = canonicalEmail(wanted);
    return roles.viewers.has(key) && !roles.admins.has(key);
  } catch (err) {
    console.error("[admin] could not read the viewer list", err);
    return false;
  }
}

/**
 * Whether `viewer`, an admin or a viewer, may look inside `owner`'s MemoryBank. A user's is
 * open to admins; an admin's own is theirs alone. Throws rather than guess when
 * the admin list can't be read.
 */
export async function canSeeFiles(viewer: string, owner: string): Promise<boolean> {
  if (sameEmail(owner, viewer)) return true;
  if (isBuiltInAdmin(owner)) return false;
  return !(await cachedRoles()).admins.has(canonicalEmail(owner));
}

/** Every admin's address: the built-in ones and those added on the admin page. */
export async function adminEmails(): Promise<string[]> {
  // One address per person, however a Gmail address is spelled.
  const all = new Map(builtInAdmins().map((email) => [canonicalEmail(email), email]));
  if (isDriveConfigured()) {
    try {
      for (const email of (await cachedRoles()).adminList) {
        if (!all.has(canonicalEmail(email))) all.set(canonicalEmail(email), email);
      }
    } catch (err) {
      // The built-in admins still hear about it.
      console.error("[admin] could not read the admin list", err);
    }
  }
  return [...all.values()];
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

/**
 * Someone who may look around the admin side: an admin, or a viewer, for whom
 * `readOnly` is true. Only for reading. Anything that changes something must
 * ask `requireAdmin` instead.
 */
export type Staff = { email: string; readOnly: boolean };

export async function requireStaff(): Promise<Staff | null> {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) return null;
  if (await isAdminEmail(email)) return { email, readOnly: false };
  return (await isViewerEmail(email)) ? { email, readOnly: true } : null;
}

/** For pages admins and viewers share: who is looking, or a redirect away. */
export async function requireStaffPage(): Promise<Staff> {
  if (!isAuthConfigured()) redirect("/login");
  const session = await auth();
  if (!session?.user?.email) redirect("/login");
  const staff = await requireStaff();
  if (!staff) redirect("/");
  return staff;
}
