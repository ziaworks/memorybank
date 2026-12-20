import { canonicalEmail, sameEmail } from "@/lib/email";
import "server-only";
import { addedAdmins, builtInAdmins } from "@/lib/admin";
import { ensureSharedDocs, ownerAuth, q } from "@/lib/drive";
import { listUserRows } from "@/lib/sheet";

/**
 * Shared Documents: files the admins open in Google's own editors and work on
 * together. Google decides who may edit, so the folder has to be shared with
 * each admin's Google account. That is done here, for admins only.
 */

const FILES = "https://www.googleapis.com/drive/v3/files";

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const { token } = await ownerAuth().getAccessToken();
  return fetch(url, {
    ...init,
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
}

async function driveJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await driveFetch(url, init);
  if (!res.ok) throw new Error(`Drive refused (${res.status}): ${await res.text()}`);
  return (await res.json()) as T;
}

type Permission = { id: string; type: string; role: string; emailAddress?: string };

const EDITORS = ["owner", "organizer", "fileOrganizer", "writer"];

async function permissionsOf(fileId: string): Promise<Permission[]> {
  const data = await driveJson<{ permissions?: Permission[] }>(
    `${FILES}/${fileId}/permissions?supportsAllDrives=true&pageSize=100&fields=permissions(id,type,role,emailAddress)`,
  );
  return data.permissions ?? [];
}

const byEmail = (permissions: Permission[], email: string) =>
  permissions.find((p) => p.emailAddress && sameEmail(p.emailAddress, email));

export type Sharing = {
  /** Who can edit in Drive. */
  editors: string[];
  /** Admins Google would not share with, usually for want of a Google account. */
  failed: string[];
};

/** Gives each of `emails` edit access to the folder, if they lack it. No email is sent. */
export async function shareDocs(emails: string[]): Promise<Sharing> {
  const folder = await ensureSharedDocs();
  const permissions = await permissionsOf(folder);
  const editors = permissions
    .filter((p) => p.emailAddress && EDITORS.includes(p.role))
    .map((p) => canonicalEmail(p.emailAddress));
  const failed: string[] = [];
  for (const email of new Set(emails.map((e) => e.toLowerCase()))) {
    if (editors.includes(canonicalEmail(email))) continue;
    const res = await driveFetch(
      `${FILES}/${folder}/permissions?supportsAllDrives=true&sendNotificationEmail=false`,
      { method: "POST", body: JSON.stringify({ type: "user", role: "writer", emailAddress: email }) },
    );
    if (res.ok) editors.push(email);
    else {
      console.error(`[docs] could not share with an admin (${res.status}): ${await res.text()}`);
      failed.push(email);
    }
  }
  return { editors, failed };
}

/** Shares the folder with every admin. */
export async function shareDocsWithAdmins(): Promise<Sharing> {
  return shareDocs([...builtInAdmins(), ...addedAdmins(await listUserRows())]);
}

/**
 * Takes back someone's access to the folder. Returns true if they can still
 * reach it because the whole MemoryBank folder is shared with them in Drive,
 * which only the owner should change.
 */
export async function unshareDocs(email: string): Promise<boolean> {
  const root = process.env.DRIVE_ROOT_FOLDER_ID!;
  if (byEmail(await permissionsOf(root), email)) return true;
  const folder = await ensureSharedDocs();
  const permission = byEmail(await permissionsOf(folder), email);
  if (permission && permission.role !== "owner") {
    const res = await driveFetch(
      `${FILES}/${folder}/permissions/${permission.id}?supportsAllDrives=true`,
      { method: "DELETE" },
    );
    if (!res.ok) throw new Error(`Drive refused to remove access (${res.status})`);
  }
  return false;
}

export type SharedDoc = {
  id: string;
  name: string;
  mimeType: string;
  /** Opens it in Google, in the editor for its type. */
  url: string;
  modified: string;
};

/** What is in Shared Documents, last changed first. */
export async function listSharedDocs(folderId: string): Promise<SharedDoc[]> {
  const query = encodeURIComponent(`'${q(folderId)}' in parents and trashed=false`);
  const data = await driveJson<{
    files?: {
      id: string;
      name?: string;
      mimeType?: string;
      webViewLink?: string;
      modifiedTime?: string;
    }[];
  }>(
    `${FILES}?q=${query}&orderBy=modifiedTime%20desc&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name,mimeType,webViewLink,modifiedTime)`,
  );
  return (data.files ?? []).map((f) => ({
    id: f.id,
    name: f.name ?? "Untitled",
    mimeType: f.mimeType ?? "application/octet-stream",
    url: f.webViewLink ?? "",
    modified: f.modifiedTime ?? "",
  }));
}

const NEW_TYPES = ["document", "spreadsheet", "presentation"] as const;
export type NewDocType = (typeof NEW_TYPES)[number];

export const isNewDocType = (value: unknown): value is NewDocType =>
  NEW_TYPES.includes(value as NewDocType);

/** A new, empty Google file in Shared Documents. Returns the link that opens it. */
export async function createSharedDoc(type: NewDocType, name: string): Promise<string> {
  const file = await driveJson<{ webViewLink: string }>(
    `${FILES}?supportsAllDrives=true&fields=webViewLink`,
    {
      method: "POST",
      body: JSON.stringify({
        name,
        mimeType: `application/vnd.google-apps.${type}`,
        parents: [await ensureSharedDocs()],
      }),
    },
  );
  return file.webViewLink;
}
