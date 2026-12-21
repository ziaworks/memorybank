import "server-only";
import { adminEmails, isAdminEmail } from "@/lib/admin";
import { sameEmail } from "@/lib/email";
import { sendEmails } from "@/lib/emailLink";
import {
  findBank,
  findNewUploads,
  findPersonFolder,
  findSharedFolder,
  markUploadAlertsSent,
  memoryBankName,
  pendingUploadAlerts,
  queueUploadAlerts,
  SHARED_DOCS_NAME,
  type PendingUpload,
} from "@/lib/drive";
import { formatBytes } from "@/lib/format";
import type { UploadTarget } from "@/lib/session";

type Target = Extract<UploadTarget, { ok: true }>;
type Into = { adminFolderId?: string; bankFolderId?: string };

// "a:<id>" or "b:<id>": where an admin chose to upload, kept with the file until the hourly email.
const intoKey = (into: Into) =>
  into.adminFolderId !== undefined
    ? `a:${into.adminFolderId}`
    : into.bankFolderId !== undefined
      ? `b:${into.bankFolderId}`
      : "";
const intoFrom = (key: string): Into =>
  key.startsWith("a:")
    ? { adminFolderId: key.slice(2) }
    : key.startsWith("b:")
      ? { bankFolderId: key.slice(2) }
      : {};

// The most file names one email lists for each person and place. The rest are counted.
const LISTED = 10;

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
 * Notes that files were just added, so the next hourly email to the admins
 * mentions them. Nothing is sent now. Nothing here may be taken from the
 * request except the file ids, which Drive vouches for. Returns how many files
 * were queued.
 */
export async function announceUploads(opts: {
  ids: string[];
  target: Target;
  into: Into;
}): Promise<number> {
  const { target, into } = opts;
  const files = (await findNewUploads(opts.ids, target.folder.id)).filter((f) => !f.alerted);
  if (files.length === 0) return 0;
  await queueUploadAlerts(files, {
    by: target.email,
    byName: target.uploader,
    into: intoKey(into),
  });
  return files.length;
}

type Group = { upload: PendingUpload["note"]; folderId: string; files: PendingUpload[] };
type Section = { by: string; lead: string; lines: string[]; more: number; link: string | null; count: number };

/**
 * The hourly email: every admin gets one message listing what was uploaded
 * since the last one, apart from their own uploads, then those files are
 * marked as mentioned. Sends nothing when nothing is waiting. Returns how many
 * files were covered and how many emails went out.
 */
export async function sendUploadDigest(origin: string): Promise<{ files: number; emails: number }> {
  const pending = await pendingUploadAlerts();
  if (pending.length === 0) return { files: 0, emails: 0 };

  const groups = new Map<string, Group>();
  for (const f of pending) {
    const key = [f.note.by.toLowerCase(), f.folderId, f.note.into].join("|");
    const group = groups.get(key) ?? { upload: f.note, folderId: f.folderId, files: [] };
    group.files.push(f);
    groups.set(key, group);
  }

  const sections: Section[] = [];
  for (const g of groups.values()) {
    const target: Target = {
      ok: true,
      folder: { id: g.folderId, name: "A folder" },
      uploader: g.upload.byName || g.upload.by,
      email: g.upload.by,
    };
    const where = await whereTo(target, intoFrom(g.upload.into));
    const count = g.files.length === 1 ? "1 file" : `${g.files.length} files`;
    const listed = g.files.slice(0, LISTED);
    if (where.label) {
      sections.push({
        by: g.upload.by,
        lead: `${target.uploader} (${target.email}) added ${count} to ${where.label}.`,
        lines: listed.map((f) => `${f.name}${f.size ? ` (${formatBytes(f.size)})` : ""}`),
        more: g.files.length - listed.length,
        link: where.path ? `${origin}${where.path}` : null,
        count: g.files.length,
      });
    } else {
      // Admins' own MemoryBanks are private to them, so only the fact is shared.
      sections.push({
        by: g.upload.by,
        lead: `An admin added ${count} to their own MemoryBank. Admins’ MemoryBanks are private, so the details are not shown.`,
        lines: [],
        more: 0,
        link: null,
        count: g.files.length,
      });
    }
  }

  const footer = "You get this summary each hour that files are uploaded because you are an admin of MemoryBank.";
  const messages = (await adminEmails()).flatMap((to) => {
    // Each uploader sees their own uploads on their own page, so not in their email.
    const mine = sections.filter((sec) => !sameEmail(sec.by, to));
    if (mine.length === 0) return [];
    const total = mine.reduce((n, sec) => n + sec.count, 0);
    const subject = `New uploads: ${total === 1 ? "1 file" : `${total} files`} in the last hour`;
    const text = [
      ...mine.flatMap((sec) => [
        sec.lead,
        ...sec.lines.map((l) => `- ${l}`),
        ...(sec.more ? [`…and ${sec.more} more`] : []),
        ...(sec.link ? [`Open it in MemoryBank: ${sec.link}`] : []),
        "",
      ]),
      footer,
    ].join("\n");
    const html = [
      ...mine.map((sec) =>
        [
          `<p>${escapeHtml(sec.lead)}</p>`,
          sec.lines.length
            ? `<ul>${sec.lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>${sec.more ? `<p>…and ${sec.more} more</p>` : ""}`
            : "",
          sec.link ? `<p><a href="${escapeHtml(sec.link)}">Open it in MemoryBank</a></p>` : "",
        ].join(""),
      ),
      `<p style="color:#666">${footer}</p>`,
    ].join("");
    return [{ to, subject, text, html }];
  });

  // If this throws, nothing is marked, so the next hour tries again.
  await sendEmails(messages);
  await markUploadAlertsSent(pending.map((f) => f.id));
  return { files: pending.length, emails: messages.length };
}
