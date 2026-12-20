import { sameEmail } from "@/lib/email";
import "server-only";
import { auth } from "@/auth";
import { canSeeFiles, requireAdmin } from "@/lib/admin";
import {
  ADMIN_UPLOADS_NAME,
  ensureAdminUploads,
  findBank,
  findPersonFolder,
  findSharedFolder,
  findUserFolder,
} from "@/lib/drive";
import { hasSigned } from "@/lib/signup";
import { uploaderName } from "@/lib/uploaderName";

export type UserContext =
  | { status: "signed_out" }
  | { status: "needs_signup"; email: string }
  | { status: "not_assigned"; email: string }
  | { status: "ok"; email: string; folder: { id: string; name: string } };

/**
 * Resolves the signed-in user to the folder an admin assigned them.
 * Users who have not signed the release get "needs_signup", and users with no
 * assignment get "not_assigned". Neither can upload or list files.
 */
export async function getUserContext(): Promise<UserContext> {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) return { status: "signed_out" };
  if (!(await hasSigned(email))) return { status: "needs_signup", email };
  const folder = await findUserFolder(email);
  if (!folder) return { status: "not_assigned", email };
  return { status: "ok", email, folder: { id: folder.id, name: folder.name } };
}

export type UploadTarget =
  /** `uploader`: the name added to the end of the file's name. */
  | { ok: true; folder: { id: string; name: string }; uploader: string; email: string }
  | { ok: false; status: number; error: string };

/**
 * Where an upload goes: the signed-in person's own MemoryBank or, for an admin,
 * `adminFolderId` (a folder in the shared workspace) or `bankFolderId` (someone
 * else's MemoryBank, where it lands in "Admin Uploads").
 */
export async function getUploadTarget({
  adminFolderId,
  bankFolderId,
}: {
  adminFolderId?: string;
  bankFolderId?: string;
} = {}): Promise<UploadTarget> {
  if (bankFolderId !== undefined) {
    const admin = await requireAdmin();
    if (!admin) return { ok: false, status: 403, error: "Not allowed" };
    const id = String(bankFolderId);
    const person = await findPersonFolder(id);
    // Another admin's MemoryBank is private, and your own is filled from your own page.
    const open = person
      ? !sameEmail(person.email, admin) && (await canSeeFiles(admin, person.email))
      : Boolean(await findBank(id));
    if (!open) return { ok: false, status: 404, error: "That MemoryBank was not found" };
    const uploads = await ensureAdminUploads(id);
    return {
      ok: true,
      folder: { id: uploads, name: ADMIN_UPLOADS_NAME },
      uploader: await uploaderName(admin),
      email: admin,
    };
  }
  if (adminFolderId !== undefined) {
    const admin = await requireAdmin();
    if (!admin) return { ok: false, status: 403, error: "Not allowed" };
    const folder = await findSharedFolder(String(adminFolderId));
    if (!folder) return { ok: false, status: 404, error: "That folder was not found" };
    return {
      ok: true,
      folder: { id: folder.id, name: folder.trail.at(-1)!.name },
      uploader: await uploaderName(admin),
      email: admin,
    };
  }
  const ctx = await getUserContext();
  if (ctx.status === "signed_out") return { ok: false, status: 401, error: "Not signed in" };
  if (ctx.status === "needs_signup")
    return { ok: false, status: 403, error: "Finish signing up first" };
  if (ctx.status === "not_assigned")
    return { ok: false, status: 403, error: "Your account has not been set up yet" };
  return { ok: true, folder: ctx.folder, uploader: await uploaderName(ctx.email), email: ctx.email };
}
