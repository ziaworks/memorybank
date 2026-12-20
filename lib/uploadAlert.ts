import "server-only";
import { adminEmails, isAdminEmail } from "@/lib/admin";
import { sameEmail } from "@/lib/email";
import { sendEmails } from "@/lib/emailLink";
import {
  findBank,
  findNewUploads,
  findPersonFolder,
  findSharedFolder,
  memoryBankName,
  SHARED_DOCS_NAME,
} from "@/lib/drive";
import { formatBytes } from "@/lib/format";
import type { UploadTarget } from "@/lib/session";

type Target = Extract<UploadTarget, { ok: true }>;
type Into = { adminFolderId?: string; bankFolderId?: string };

// Files already announced by this server, so a repeated report sends nothing.
const announced = new Set<string>();

// The most file names an email lists. The rest are counted.
const LISTED = 25;

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Where the files went, and the page in the app that shows them (none if it is private). */
async function whereTo(
  target: Target,
  into: Into,
): Promise<{ label: string; path: string | null }> {
  if (into.adminFolderId !== undefined) {
    const shared = await findSharedFolder(String(into.adminFolderId));
    const trail = shared?.trail.map((t) => t.name) ?? [target.folder.name];
    const sharedDocs = trail[0] === SHARED_DOCS_NAME;
    return {
      label: trail.join(" › "),
      path: sharedDocs ? "/admin/documents" : `/admin/folders/${target.folder.id}`,
    };
  }
  if (into.bankFolderId !== undefined) {
    const id = String(into.bankFolderId);
    const person = await findPersonFolder(id);
    if (person) {
      const name = `${person.firstName} ${person.lastName}`.trim();
      const bank = name ? memoryBankName(name) : person.folderName;
      return { label: `${bank} › Admin Uploads`, path: `/admin/people/${id}` };
    }
    const bank = await findBank(id);
    return { label: `${bank?.name ?? "A folder"} › Admin Uploads`, path: bank ? `/admin/banks/${id}` : null };
  }
  // Their own MemoryBank. An admin's is private: other admins can't open it.
  if (await isAdminEmail(target.email)) return { label: "", path: null };
  return { label: memoryBankName(target.uploader), path: `/admin/people/${target.folder.id}` };
}

/**
 * Emails every admin except the uploader about files that were just
 * added, once for the whole batch. Returns how many emails went out. Nothing here may be taken from the
 * request except the file ids, which Drive vouches for.
 */
export async function announceUploads(opts: {
  ids: string[];
  target: Target;
  into: Into;
  origin: string;
}): Promise<number> {
  const { target, into, origin } = opts;
  const fresh = opts.ids.filter((id) => !announced.has(id));
  const files = await findNewUploads(fresh, target.folder.id);
  if (files.length === 0) return 0;
  for (const f of files) announced.add(f.id);

  const where = await whereTo(target, into);
  const count = files.length === 1 ? "1 file" : `${files.length} files`;
  const listed = files.slice(0, LISTED);
  const more = files.length - listed.length;
  const link = where.path ? `${origin}${where.path}` : null;

  let subject: string;
  let lead: string;
  let lines: string[] = [];
  if (where.label) {
    subject = `New upload: ${count} from ${target.uploader}`;
    lead = `${target.uploader} (${target.email}) added ${count} to ${where.label}.`;
    lines = listed.map((f) => `${f.name}${f.size ? ` (${formatBytes(f.size)})` : ""}`);
  } else {
    // Admins' own MemoryBanks are private to them, so only the fact is shared.
    subject = "New upload to an admin’s private MemoryBank";
    lead = `An admin added ${count} to their own MemoryBank. Admins’ MemoryBanks are private, so the details are not shown.`;
  }
  const footer = "You get this email because you are an admin of MemoryBank.";

  const text = [
    lead,
    ...(lines.length ? ["", ...lines.map((l) => `- ${l}`), ...(more ? [`…and ${more} more`] : [])] : []),
    ...(link ? ["", `Open it in MemoryBank: ${link}`] : []),
    "",
    footer,
  ].join("\n");
  const html = [
    `<p>${escapeHtml(lead)}</p>`,
    lines.length
      ? `<ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>${more ? `<p>…and ${more} more</p>` : ""}`
      : "",
    link ? `<p><a href="${escapeHtml(link)}">Open it in MemoryBank</a></p>` : "",
    `<p style="color:#666">${footer}</p>`,
  ].join("");

  // The uploader sees their own upload on their own page, so they get no email.
  const admins = (await adminEmails()).filter((admin) => !sameEmail(admin, target.email));
  if (admins.length === 0) return 0;
  try {
    await sendEmails(admins.map((to) => ({ to, subject, text, html })));
  } catch (err) {
    // So a later report can try again.
    for (const f of files) announced.delete(f.id);
    throw err;
  }
  return admins.length;
}
