import "server-only";
import { auth as gauth, drive as gdrive } from "@googleapis/drive";

const FOLDER_MIME = "application/vnd.google-apps.folder";

export type UserIdentity = {
  email: string;
  firstName: string;
  lastName: string;
};

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

export function isDriveConfigured(): boolean {
  return Boolean(
    process.env.AUTH_GOOGLE_ID &&
      process.env.AUTH_GOOGLE_SECRET &&
      process.env.DRIVE_OWNER_REFRESH_TOKEN &&
      process.env.DRIVE_ROOT_FOLDER_ID,
  );
}

/** OAuth client acting as the Drive owner account (refresh-token based). */
function ownerAuth() {
  const client = new gauth.OAuth2(
    requireEnv("AUTH_GOOGLE_ID"),
    requireEnv("AUTH_GOOGLE_SECRET"),
  );
  client.setCredentials({
    refresh_token: requireEnv("DRIVE_OWNER_REFRESH_TOKEN"),
  });
  return client;
}

function driveClient() {
  return gdrive({ version: "v3", auth: ownerAuth() });
}

const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

/** "First Last" with characters Drive/people would dislike removed. */
export function folderNameFor(user: UserIdentity): string {
  const raw = `${user.firstName} ${user.lastName}`
    .replace(/[\u0000-\u001f\\/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (raw || user.email.split("@")[0]).slice(0, 120);
}

// De-dupes concurrent first-time folder creation within one server instance.
const inflight = new Map<string, Promise<{ id: string; name: string }>>();

/**
 * Finds the user's folder (matched by the owner email stored in appProperties)
 * or creates "First Last" under the root. If that name belongs to someone else
 * we use "First Last (2)", "(3)", ...
 */
export function ensureUserFolder(
  user: UserIdentity,
): Promise<{ id: string; name: string }> {
  const email = user.email.toLowerCase();
  const existing = inflight.get(email);
  if (existing) return existing;
  const p = doEnsureUserFolder({ ...user, email }).finally(() =>
    inflight.delete(email),
  );
  inflight.set(email, p);
  return p;
}

async function doEnsureUserFolder(user: UserIdentity) {
  const drive = driveClient();
  const root = requireEnv("DRIVE_ROOT_FOLDER_ID");

  const found = await drive.files.list({
    q: `'${q(root)}' in parents and mimeType='${FOLDER_MIME}' and trashed=false and appProperties has { key='ownerEmail' and value='${q(user.email)}' }`,
    fields: "files(id,name)",
    pageSize: 1,
    spaces: "drive",
  });
  const hit = found.data.files?.[0];
  if (hit?.id) return { id: hit.id, name: hit.name ?? folderNameFor(user) };

  const base = folderNameFor(user);
  const siblings = await drive.files.list({
    q: `'${q(root)}' in parents and mimeType='${FOLDER_MIME}' and trashed=false and name contains '${q(base)}'`,
    fields: "files(name)",
    pageSize: 1000,
    spaces: "drive",
  });
  const taken = new Set((siblings.data.files ?? []).map((f) => f.name));
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} (${n})`;

  const created = await drive.files.create({
    requestBody: {
      name,
      mimeType: FOLDER_MIME,
      parents: [root],
      appProperties: { ownerEmail: user.email },
    },
    fields: "id,name",
  });
  return { id: created.data.id!, name: created.data.name ?? name };
}

export type DriveFileInfo = {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  createdTime: string;
};

export async function listUserFiles(folderId: string): Promise<DriveFileInfo[]> {
  const drive = driveClient();
  const res = await drive.files.list({
    q: `'${q(folderId)}' in parents and trashed=false`,
    fields: "files(id,name,mimeType,size,createdTime)",
    orderBy: "createdTime desc",
    pageSize: 100,
    spaces: "drive",
  });
  return (res.data.files ?? []).map((f) => ({
    id: f.id!,
    name: f.name ?? "Untitled",
    mimeType: f.mimeType ?? "application/octet-stream",
    size: f.size ? Number(f.size) : null,
    createdTime: f.createdTime ?? "",
  }));
}

/**
 * Starts a Drive resumable upload and returns the session URL. The browser
 * PUTs the file straight to that URL (no Vercel body-size limit). `origin`
 * must be the page origin so Google answers the browser with CORS headers.
 */
export async function createUploadSession(opts: {
  folderId: string;
  name: string;
  mimeType: string;
  size: number;
  origin: string;
}): Promise<string> {
  const { token } = await ownerAuth().getAccessToken();
  if (!token) throw new Error("Could not get a Drive access token");

  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": opts.mimeType,
        "X-Upload-Content-Length": String(opts.size),
        Origin: opts.origin,
      },
      body: JSON.stringify({ name: opts.name, parents: [opts.folderId] }),
    },
  );
  const location = res.headers.get("location");
  if (!res.ok || !location) {
    throw new Error(`Drive refused the upload session (${res.status})`);
  }
  return location;
}

/** Server-side save of a stream (used for Dropbox imports). */
export async function saveStream(opts: {
  folderId: string;
  name: string;
  mimeType: string;
  body: NodeJS.ReadableStream;
}) {
  const drive = driveClient();
  const res = await drive.files.create({
    requestBody: { name: opts.name, parents: [opts.folderId] },
    media: { mimeType: opts.mimeType, body: opts.body },
    fields: "id,name",
  });
  return res.data;
}
