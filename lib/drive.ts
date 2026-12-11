import "server-only";
import { auth as gauth, drive as gdrive } from "@googleapis/drive";

const FOLDER_MIME = "application/vnd.google-apps.folder";

export type UserIdentity = {
  email: string;
  firstName: string;
  lastName: string;
};

export type Story = { id: string; name: string };

export type Assignment = {
  email: string;
  firstName: string;
  lastName: string;
  folderId: string;
  folderName: string;
  storyId: string;
  storyName: string;
};

export function requireEnv(name: string): string {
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

let ownerClient: InstanceType<typeof gauth.OAuth2> | null = null;

/**
 * OAuth client acting as the Drive owner account (refresh-token based).
 * Reused so its access token is too: a page of thumbnails is many requests.
 */
export function ownerAuth() {
  if (ownerClient) return ownerClient;
  const client = new gauth.OAuth2(
    requireEnv("AUTH_GOOGLE_ID"),
    requireEnv("AUTH_GOOGLE_SECRET"),
  );
  client.setCredentials({
    refresh_token: requireEnv("DRIVE_OWNER_REFRESH_TOKEN"),
  });
  ownerClient = client;
  return client;
}

function driveClient() {
  return gdrive({ version: "v3", auth: ownerAuth() });
}

/** Escape a value for use inside a single-quoted Drive query string. */
export const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

/** "First Last" with characters Drive/people would dislike removed. */
export function folderNameFor(user: UserIdentity): string {
  const raw = `${user.firstName} ${user.lastName}`
    .replace(/[\u0000-\u001f\\/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (raw || user.email.split("@")[0]).slice(0, 120);
}

/* ------------------------------------------------------------------ */
/* Stories: the folders in the MemoryBank root folder, plus each       */
/* admin's project folder inside "_ADMIN PROJECT FOLDERS".             */
/* ------------------------------------------------------------------ */

const ADMIN_GROUP_NAME = "_ADMIN PROJECT FOLDERS";
// Marks that folder, so it can be renamed in Drive and still be found.
const ADMIN_GROUP_KIND = "admin-projects";

type DriveFolder = { id: string; name: string; props: Record<string, string> };

async function foldersIn(parentId: string): Promise<DriveFolder[]> {
  const res = await driveClient().files.list({
    q: `'${q(parentId)}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`,
    fields: "files(id,name,appProperties)",
    pageSize: 1000,
    spaces: "drive",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  return (res.data.files ?? []).map((f) => ({
    id: f.id!,
    name: f.name ?? "Untitled",
    props: f.appProperties ?? {},
  }));
}

async function createFolder(
  name: string,
  parentId: string,
  appProperties: Record<string, string>,
): Promise<string> {
  const res = await driveClient().files.create({
    requestBody: { name, mimeType: FOLDER_MIME, parents: [parentId], appProperties },
    fields: "id",
    supportsAllDrives: true,
  });
  return res.data.id!;
}

const isAdminGroup = (f: DriveFolder) =>
  f.props.kind === ADMIN_GROUP_KIND || f.name.trim() === ADMIN_GROUP_NAME;

/** Top-level folders that hold people. */
const isTopStory = (f: DriveFolder) => !isAdminGroup(f) && f.props.kind !== RELEASES_KIND;

export async function listStories(): Promise<Story[]> {
  const top = await foldersIn(requireEnv("DRIVE_ROOT_FOLDER_ID"));
  const group = top.find(isAdminGroup);
  const projects = group ? await foldersIn(group.id) : [];
  return [...top.filter(isTopStory), ...projects]
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
}

// "Whitney’s" typed in Drive and "Whitney's" made here are the same name.
const sameName = (a: string, b: string) => {
  const plain = (s: string) => s.replace(/’/g, "'").trim().toLowerCase();
  return plain(a) === plain(b);
};

/**
 * Every admin has a project folder inside "_ADMIN PROJECT FOLDERS". Finds
 * theirs, moving it in if it is still at the top level, or makes a new one.
 */
export async function ensureAdminProject(user: UserIdentity): Promise<Story> {
  const email = user.email.toLowerCase();
  const root = requireEnv("DRIVE_ROOT_FOLDER_ID");
  const top = await foldersIn(root);
  const groupId =
    top.find(isAdminGroup)?.id ??
    (await createFolder(ADMIN_GROUP_NAME, root, { kind: ADMIN_GROUP_KIND }));
  const candidates = [
    ...(await foldersIn(groupId)).map((f) => ({ ...f, parent: groupId })),
    ...top.filter(isTopStory).map((f) => ({ ...f, parent: root })),
  ];

  const first = user.firstName.trim() || email.split("@")[0];
  const nameFor = (who: string) =>
    `${who.replace(/[\u0000-\u001f\\/]/g, " ").slice(0, 100)}'s Project Folder`;
  const usual = nameFor(first);
  const mine =
    candidates.find((f) => f.props.adminEmail === email) ??
    candidates.find((f) => !f.props.adminEmail && sameName(f.name, usual));

  if (mine) {
    await driveClient().files.update({
      fileId: mine.id,
      ...(mine.parent === groupId ? {} : { addParents: groupId, removeParents: mine.parent }),
      requestBody: { appProperties: { adminEmail: email } },
      fields: "id",
      supportsAllDrives: true,
    });
    return { id: mine.id, name: mine.name };
  }

  // Another admin with the same first name already has the short one.
  const taken = candidates.some((f) => sameName(f.name, usual));
  const name = taken ? nameFor(`${first} ${user.lastName.trim()}`.trim()) : usual;
  return { id: await createFolder(name, groupId, { adminEmail: email }), name };
}

/* ------------------------------------------------------------------ */
/* Signed releases: one document per person, in a folder of their own. */
/* ------------------------------------------------------------------ */

// Marks the folder so it is not mistaken for a Story.
const RELEASES_KIND = "releases";

async function releasesFolderId(): Promise<string> {
  const drive = driveClient();
  const root = requireEnv("DRIVE_ROOT_FOLDER_ID");
  const found = await drive.files.list({
    q: `'${q(root)}' in parents and mimeType='${FOLDER_MIME}' and trashed=false and appProperties has { key='kind' and value='${RELEASES_KIND}' }`,
    fields: "files(id)",
    pageSize: 1,
    spaces: "drive",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  if (found.data.files?.[0]?.id) return found.data.files[0].id;
  const created = await drive.files.create({
    requestBody: {
      name: "Signed Releases",
      mimeType: FOLDER_MIME,
      parents: [root],
      appProperties: { kind: RELEASES_KIND },
    },
    fields: "id",
    supportsAllDrives: true,
  });
  return created.data.id!;
}

/** Saves `text` as a Google Doc and returns its link. */
export async function saveSignedRelease(name: string, text: string): Promise<string> {
  const res = await driveClient().files.create({
    requestBody: {
      name,
      mimeType: "application/vnd.google-apps.document",
      parents: [await releasesFolderId()],
    },
    media: { mimeType: "text/plain", body: text },
    fields: "id,webViewLink",
    supportsAllDrives: true,
  });
  return res.data.webViewLink ?? `https://docs.google.com/document/d/${res.data.id}`;
}

/* ------------------------------------------------------------------ */
/* Per-user folders: Story_N / "First Last", matched by owner email.   */
/* ------------------------------------------------------------------ */

type FolderHit = { id: string; name: string; storyId: string };

// Short-lived cache so each upload request does not re-query Drive.
const CACHE_MS = 30_000;
const folderCache = new Map<string, { at: number; value: FolderHit | null }>();

export function clearFolderCache(email?: string) {
  if (email) folderCache.delete(email.toLowerCase());
  else folderCache.clear();
}

async function queryUserFolder(email: string): Promise<FolderHit | null> {
  const drive = driveClient();
  const res = await drive.files.list({
    q: `mimeType='${FOLDER_MIME}' and trashed=false and appProperties has { key='ownerEmail' and value='${q(email)}' }`,
    fields: "files(id,name,parents)",
    pageSize: 1,
    spaces: "drive",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  const f = res.data.files?.[0];
  if (!f?.id) return null;
  return { id: f.id, name: f.name ?? "", storyId: f.parents?.[0] ?? "" };
}

/** The user's assigned folder, or null if the admin has not assigned them. */
export async function findUserFolder(
  rawEmail: string,
  opts: { fresh?: boolean } = {},
): Promise<FolderHit | null> {
  const email = rawEmail.toLowerCase();
  const cached = folderCache.get(email);
  if (!opts.fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  const value = await queryUserFolder(email);
  folderCache.set(email, { at: Date.now(), value });
  return value;
}

/** "Base", "Base (2)", ... whichever is free inside `storyId`. */
async function uniqueFolderName(base: string, storyId: string, excludeId?: string) {
  const drive = driveClient();
  const res = await drive.files.list({
    q: `'${q(storyId)}' in parents and mimeType='${FOLDER_MIME}' and trashed=false and name contains '${q(base)}'`,
    fields: "files(id,name)",
    pageSize: 1000,
    spaces: "drive",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  const taken = new Set(
    (res.data.files ?? []).filter((f) => f.id !== excludeId).map((f) => f.name),
  );
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} (${n})`;
  return name;
}

/**
 * Admin action: assign `user` to a Story. Creates their folder in that Story,
 * or (if they already have one) moves/renames it. Files are never deleted.
 */
export async function assignUser(
  user: UserIdentity,
  storyId: string,
  /** The Story, if it was only just made and may not be listed by Drive yet. */
  known?: Story,
): Promise<{ folderId: string; folderName: string; story: Story; moved: boolean }> {
  const email = user.email.toLowerCase();
  const story = known ?? (await listStories()).find((s) => s.id === storyId);
  if (!story) throw new AssignError("That Story folder was not found.");

  const drive = driveClient();
  const existing = await findUserFolder(email, { fresh: true });
  const base = folderNameFor({ ...user, email });
  const appProperties = {
    ownerEmail: email,
    firstName: user.firstName.trim().slice(0, 50),
    lastName: user.lastName.trim().slice(0, 50),
  };

  let folderId: string;
  let folderName: string;
  let moved = false;

  if (existing) {
    folderId = existing.id;
    moved = existing.storyId !== storyId;
    folderName = await uniqueFolderName(base, storyId, existing.id);
    await drive.files.update({
      fileId: existing.id,
      ...(moved ? { addParents: storyId, removeParents: existing.storyId } : {}),
      requestBody: { name: folderName, appProperties },
      fields: "id",
      supportsAllDrives: true,
    });
  } else {
    folderName = await uniqueFolderName(base, storyId);
    const created = await drive.files.create({
      requestBody: {
        name: folderName,
        mimeType: FOLDER_MIME,
        parents: [storyId],
        appProperties,
      },
      fields: "id",
      supportsAllDrives: true,
    });
    folderId = created.data.id!;
  }

  clearFolderCache(email);
  return { folderId, folderName, story, moved };
}

export class AssignError extends Error {}

/** Admin action: revoke access. The folder and its files stay in Drive. */
export async function removeAccess(rawEmail: string): Promise<boolean> {
  const email = rawEmail.toLowerCase();
  const existing = await findUserFolder(email, { fresh: true });
  if (!existing) return false;
  await driveClient().files.update({
    fileId: existing.id,
    // Setting a property to null deletes it.
    requestBody: { appProperties: { ownerEmail: null } as unknown as Record<string, string> },
    fields: "id",
    supportsAllDrives: true,
  });
  clearFolderCache(email);
  return true;
}

/** Everyone currently assigned, across all Stories. */
export async function listAssignments(stories?: Story[]): Promise<Assignment[]> {
  const drive = driveClient();
  const all = stories ?? (await listStories());
  const perStory = await Promise.all(
    all.map(async (s) => {
      const res = await drive.files.list({
        q: `'${q(s.id)}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`,
        fields: "files(id,name,appProperties)",
        pageSize: 1000,
        spaces: "drive",
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });
      return (res.data.files ?? [])
        .filter((f) => f.id && f.appProperties?.ownerEmail)
        .map<Assignment>((f) => ({
          email: f.appProperties!.ownerEmail,
          firstName: f.appProperties!.firstName ?? "",
          lastName: f.appProperties!.lastName ?? "",
          folderId: f.id!,
          folderName: f.name ?? "",
          storyId: s.id,
          storyName: s.name,
        }));
    }),
  );
  return perStory
    .flat()
    .sort((a, b) => a.folderName.localeCompare(b.folderName, undefined, { sensitivity: "base" }));
}

// Remembered briefly: a page of thumbnails asks about the same folder many times.
const personCache = new Map<string, { at: number; value: Assignment | null }>();

/**
 * The assigned person whose folder this is. Admins may browse these folders and
 * nothing else in the owner's Drive.
 */
export async function findPersonFolder(
  folderId: string,
  opts: { fresh?: boolean } = {},
): Promise<Assignment | null> {
  if (!/^[\w-]+$/.test(folderId)) return null;
  const cached = personCache.get(folderId);
  if (!opts.fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.value;

  let value: Assignment | null = null;
  try {
    const [{ data }, stories] = await Promise.all([
      driveClient().files.get({
        fileId: folderId,
        fields: "id,name,mimeType,parents,trashed,appProperties",
        supportsAllDrives: true,
      }),
      listStories(),
    ]);
    const story = stories.find((s) => data.parents?.includes(s.id));
    const props = data.appProperties;
    if (!data.trashed && data.mimeType === FOLDER_MIME && story && props?.ownerEmail) {
      value = {
        email: props.ownerEmail,
        firstName: props.firstName ?? "",
        lastName: props.lastName ?? "",
        folderId,
        folderName: data.name ?? "",
        storyId: story.id,
        storyName: story.name,
      };
    }
  } catch (err) {
    if ((err as { code?: number | string }).code != 404) throw err;
  }
  personCache.set(folderId, { at: Date.now(), value });
  return value;
}

/* ------------------------------------------------------------------ */
/* Files                                                               */
/* ------------------------------------------------------------------ */

export type DriveFileInfo = {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  hasThumbnail: boolean;
};

/** Every file in the folder, newest first. The page splits them up. */
export async function listUserFiles(folderId: string): Promise<DriveFileInfo[]> {
  const drive = driveClient();
  const files: DriveFileInfo[] = [];
  let pageToken: string | undefined;
  do {
    const res = await drive.files.list({
      q: `'${q(folderId)}' in parents and mimeType!='${FOLDER_MIME}' and trashed=false`,
      fields: "nextPageToken,files(id,name,mimeType,size,hasThumbnail)",
      orderBy: "createdTime desc",
      pageSize: 1000,
      pageToken,
      spaces: "drive",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    for (const f of res.data.files ?? []) {
      files.push({
        id: f.id!,
        name: f.name ?? "Untitled",
        mimeType: f.mimeType ?? "application/octet-stream",
        size: f.size ? Number(f.size) : null,
        hasThumbnail: Boolean(f.hasThumbnail),
      });
    }
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);
  return files;
}

/**
 * The file, only if it sits directly in `folderId`. Every per-file action goes
 * through this: the owner account can reach everyone's files, a user must not.
 */
async function findFileInFolder(folderId: string, fileId: string) {
  if (!/^[\w-]+$/.test(fileId)) return null;
  try {
    const { data } = await driveClient().files.get({
      fileId,
      fields: "id,name,mimeType,parents,trashed,thumbnailLink",
      supportsAllDrives: true,
    });
    const ok =
      !data.trashed && data.mimeType !== FOLDER_MIME && data.parents?.includes(folderId);
    return ok ? data : null;
  } catch (err) {
    if ((err as { code?: number | string }).code == 404) return null;
    throw err;
  }
}

/** The bytes of one file in the folder, for an admin to view or download. */
export async function fetchFileContent(folderId: string, fileId: string, range: string | null) {
  const file = await findFileInFolder(folderId, fileId);
  // Google's own document types have no bytes to download.
  if (!file?.id || file.mimeType?.startsWith("application/vnd.google-apps")) return null;
  const { token } = await ownerAuth().getAccessToken();
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${token}`, ...(range ? { Range: range } : {}) } },
  );
  if (!res.ok || !res.body) return null;
  return {
    name: file.name ?? "file",
    mimeType: file.mimeType ?? "application/octet-stream",
    res,
  };
}

/** Moves a file to the Drive trash (recoverable). False if it is not theirs. */
export async function trashUserFile(folderId: string, fileId: string): Promise<boolean> {
  if (!(await findFileInFolder(folderId, fileId))) return false;
  await driveClient().files.update({
    fileId,
    requestBody: { trashed: true },
    fields: "id",
    supportsAllDrives: true,
  });
  return true;
}

/** Drive's preview image for one of the user's files, or null if there is none. */
export async function fetchThumbnail(folderId: string, fileId: string) {
  const file = await findFileInFolder(folderId, fileId);
  if (!file?.thumbnailLink) return null;
  const url = new URL(file.thumbnailLink);
  // The request carries the owner's token, so it only ever goes to Google.
  if (url.protocol !== "https:" || !/\.(googleusercontent|google)\.com$/.test(url.hostname)) {
    return null;
  }
  const { token } = await ownerAuth().getAccessToken();
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !res.body || !type.startsWith("image/")) return null;
  return { body: res.body, type };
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
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name",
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
    supportsAllDrives: true,
  });
  return res.data;
}
