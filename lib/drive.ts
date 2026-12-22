import { canonicalEmail, isGmailAddress, sameEmail } from "@/lib/email";
import "server-only";
import { auth as gauth, drive as gdrive } from "@googleapis/drive";
import { canDownload } from "@/lib/format";

const FOLDER_MIME = "application/vnd.google-apps.folder";

export type UserIdentity = {
  email: string;
  firstName: string;
  lastName: string;
};

/**
 * `adminProject`: it is the admins' shared "Admin Folder". `rootFor`: the email
 * of the person it was added for with "Add New", if it was.
 */
export type Story = { id: string; name: string; adminProject: boolean; rootFor?: string };

export type Assignment = {
  email: string;
  firstName: string;
  lastName: string;
  folderId: string;
  folderName: string;
  /** The top folder (Story) they are in, even if they are a level deeper inside it. */
  storyId: string;
  storyName: string;
  /** The folder their own folder sits directly in: the Story, or a root folder moved inside it. */
  parentId: string;
  /** The Story they were in before they were given more root folders. */
  homeStoryId?: string;
  /** The email of the user who invited them as friends and family, if one did. */
  invitedBy?: string;
  /** An admin has hidden their own Friends and Family list from them. */
  friendsHidden?: boolean;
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
/* Stories: the folders in the MemoryBank root folder, plus the one    */
/* "Admin Folder" that all admins share.                               */
/* ------------------------------------------------------------------ */

// The Admin Folder: what it is called in Drive, and on screen.
const ADMIN_GROUP_NAME = "_ADMIN PROJECT FOLDERS";
const ADMIN_FOLDER_NAME = "Admin Folder";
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

// Old folders put away in Drive. The app never looks inside.
const isArchive = (f: DriveFolder) => f.props.kind === "archive" || f.name.trim() === "_ARCHIVE";

// The documents admins edit together. It sits outside the Admin Folder, so that
// sharing it in Drive never shares anyone's MemoryBank.
export const SHARED_DOCS_NAME = "Shared Documents";
const SHARED_DOCS_KIND = "shared-docs";

const isSharedDocs = (f: DriveFolder) =>
  f.props.kind === SHARED_DOCS_KIND || f.name.trim() === SHARED_DOCS_NAME;

/** Top-level folders that hold people. */
const isTopStory = (f: DriveFolder) =>
  !isAdminGroup(f) && !isSharedDocs(f) && !isArchive(f) && f.props.kind !== RELEASES_KIND;

const adminFolder = (id: string): Story => ({ id, name: ADMIN_FOLDER_NAME, adminProject: true });

export async function listStories(): Promise<Story[]> {
  const top = await foldersIn(requireEnv("DRIVE_ROOT_FOLDER_ID"));
  const stories: Story[] = top
    .filter(isTopStory)
    .map((f) => ({ id: f.id, name: f.name, adminProject: false, rootFor: f.props.rootFor }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  const group = top.find(isAdminGroup);
  return group ? [...stories, adminFolder(group.id)] : stories;
}

/**
 * The top folder that holds `folderId`, or is `folderId`. A person's folder can
 * be a level or two down when someone moves a root folder inside another one in
 * Drive.
 */
export async function storyHolding(folderId: string | undefined, stories: Story[]): Promise<Story | null> {
  let current = folderId;
  for (let depth = 0; current && depth < 4; depth++) {
    const story = stories.find((s) => s.id === current);
    if (story) return story;
    try {
      const { data } = await driveClient().files.get({
        fileId: current,
        fields: "parents,trashed",
        supportsAllDrives: true,
      });
      if (data.trashed) return null;
      current = data.parents?.[0];
    } catch (err) {
      if ((err as { code?: number | string }).code == 404) return null;
      throw err;
    }
  }
  return null;
}

// "Whitney’s" typed in Drive and "Whitney's" made here are the same name.
const sameName = (a: string, b: string) => {
  const plain = (s: string) => s.replace(/’/g, "'").trim().toLowerCase();
  return plain(a) === plain(b);
};

/**
 * The admins' shared folder, made if it is not there yet. Their uploads go in
 * it, and each admin's own (private) MemoryBank is kept in it too.
 */
export async function ensureAdminFolder(): Promise<Story> {
  const root = requireEnv("DRIVE_ROOT_FOLDER_ID");
  const group = (await foldersIn(root)).find(isAdminGroup);
  return adminFolder(
    group?.id ?? (await createFolder(ADMIN_GROUP_NAME, root, { kind: ADMIN_GROUP_KIND })),
  );
}

/** The "Shared Documents" folder, or null if there is none. Never makes it. */
export async function findSharedDocs(): Promise<string | null> {
  const found = (await foldersIn(requireEnv("DRIVE_ROOT_FOLDER_ID"))).find(isSharedDocs);
  return found?.id ?? madeSharedDocs;
}

let sharedDocsLookup: Promise<string> | null = null;
// Remembered, since Drive can take a few seconds to list a folder just made.
let madeSharedDocs: string | null = null;

/** The "Shared Documents" folder, made if it is not there yet. */
export function ensureSharedDocs(): Promise<string> {
  sharedDocsLookup ??= (async () => {
    const root = requireEnv("DRIVE_ROOT_FOLDER_ID");
    const found = (await foldersIn(root)).find(isSharedDocs);
    if (found) return found.id;
    if (madeSharedDocs) return madeSharedDocs;
    madeSharedDocs = await createFolder(SHARED_DOCS_NAME, root, { kind: SHARED_DOCS_KIND });
    return madeSharedDocs;
  })().finally(() => (sharedDocsLookup = null));
  return sharedDocsLookup;
}

/* ------------------------------------------------------------------ */
/* The admins' shared workspace: the Admin Folder, Shared Documents    */
/* and the folders inside them, but never anyone's MemoryBank.         */
/* ------------------------------------------------------------------ */

/**
 * Someone's MemoryBank. It keeps some of these properties even after they are
 * removed, and one made by hand in Drive is told by its name.
 */
const isMemoryBank = (name: string, props: Record<string, string>) =>
  ["ownerEmail", "firstName", "lastName", "invitedBy", "homeStory"].some((key) => key in props) ||
  /['’]s MemoryBank/i.test(name);

/** `trail` runs from the Admin Folder, or Shared Documents, down to this folder. */
export type SharedFolder = { id: string; trail: { id: string; name: string }[] };

const sharedCache = new Map<string, { at: number; value: SharedFolder }>();

/**
 * The Admin Folder, or a folder anywhere inside it, which all admins share.
 * Admins' private MemoryBanks are in there too, so every folder on the way up
 * is checked. Everything that reads or writes the workspace goes through this.
 */
export async function findSharedFolder(id: string): Promise<SharedFolder | null> {
  if (!/^[\w-]+$/.test(id)) return null;
  const hit = sharedCache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;

  const top = await foldersIn(requireEnv("DRIVE_ROOT_FOLDER_ID"));
  const roots = top.flatMap((f) => {
    if (isAdminGroup(f)) return [{ id: f.id, name: ADMIN_FOLDER_NAME }];
    return isSharedDocs(f) ? [{ id: f.id, name: SHARED_DOCS_NAME }] : [];
  });
  // Just made, and perhaps not listed yet.
  if (madeSharedDocs && !roots.some((r) => r.id === madeSharedDocs)) {
    roots.push({ id: madeSharedDocs, name: SHARED_DOCS_NAME });
  }
  const trail: SharedFolder["trail"] = [];
  let current = id;
  for (let depth = 0; current && depth < 12; depth++) {
    const project = roots.find((r) => r.id === current);
    if (project) {
      const value = { id, trail: [{ id: project.id, name: project.name }, ...trail] };
      sharedCache.set(id, { at: Date.now(), value });
      return value;
    }
    try {
      const { data } = await driveClient().files.get({
        fileId: current,
        fields: "name,mimeType,parents,trashed,appProperties",
        supportsAllDrives: true,
      });
      const name = data.name ?? "Untitled";
      if (data.trashed || data.mimeType !== FOLDER_MIME) return null;
      if (isMemoryBank(name, data.appProperties ?? {})) return null;
      trail.unshift({ id: current, name });
      current = data.parents?.[0] ?? "";
    } catch (err) {
      if ((err as { code?: number | string }).code == 404) return null;
      throw err;
    }
  }
  return null;
}

export type FolderEntry = {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
  size: number | null;
  modified: string;
};

/** What is in a shared folder: folders first, then files, each by name. */
export async function listSharedFolder(folderId: string): Promise<FolderEntry[]> {
  const drive = driveClient();
  const entries: FolderEntry[] = [];
  let pageToken: string | undefined;
  do {
    const res = await drive.files.list({
      q: `'${q(folderId)}' in parents and trashed=false`,
      fields: "nextPageToken,files(id,name,mimeType,size,modifiedTime,appProperties)",
      orderBy: "folder,name_natural",
      pageSize: 1000,
      pageToken,
      spaces: "drive",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    for (const f of res.data.files ?? []) {
      const name = f.name ?? "Untitled";
      const isFolder = f.mimeType === FOLDER_MIME;
      if (isFolder && isMemoryBank(name, f.appProperties ?? {})) continue;
      entries.push({
        id: f.id!,
        name,
        mimeType: f.mimeType ?? "application/octet-stream",
        isFolder,
        size: f.size ? Number(f.size) : null,
        modified: f.modifiedTime ?? "",
      });
    }
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);
  return entries;
}

export class FolderError extends Error {}

/** A folder name as typed, with characters Drive/people would dislike removed. */
const cleanFolderName = (typed: string) =>
  typed
    .replace(/[\u0000-\u001f\\/]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);

/** Admin action: a new folder inside a shared one. */
export async function createSharedFolder(parentId: string, rawName: string): Promise<string> {
  const name = cleanFolderName(rawName);
  if (!name) throw new FolderError("Give the folder a name.");
  if (isMemoryBank(name, {})) {
    throw new FolderError("That name is kept for people’s MemoryBanks. Try another.");
  }
  if ((await foldersIn(parentId)).some((f) => sameName(f.name, name))) {
    throw new FolderError("There’s already a folder with that name here.");
  }
  return createFolder(name, parentId, { kind: "shared" });
}

/** What a user's folder is called, in Drive and on screen. */
export const memoryBankName = (name: string) => `${name}'s MemoryBank`;

/**
 * "First Last's MemoryBank" in the main folder, for someone added without
 * choosing a Story. Reuses the one made for them before, if there is one.
 */
export function ensurePersonStory(user: UserIdentity): Promise<Story> {
  const email = user.email.toLowerCase();
  return oneAtATime(`story:${canonicalEmail(email)}`, async () => {
    const stories = await listStories();
    const mine = stories.find((s) => sameEmail(s.rootFor, email) && !s.adminProject);
    if (mine) return mine;
    // Made a moment ago, and perhaps not listed yet.
    const lately = madeStories.get(canonicalEmail(email));
    if (lately && Date.now() - lately.at < JUST_MADE_MS) return lately.story;

    const base = memoryBankName(folderNameFor(user));
    let name = base;
    for (let n = 2; stories.some((s) => sameName(s.name, name)); n++) name = `${base} (${n})`;
    const id = await createFolder(name, requireEnv("DRIVE_ROOT_FOLDER_ID"), { rootFor: email });
    const story: Story = { id, name, adminProject: false, rootFor: email };
    madeStories.set(canonicalEmail(email), { at: Date.now(), story });
    return story;
  });
}
// Stories made a moment ago, which Drive may not list yet.
const madeStories = new Map<string, { at: number; story: Story }>();

/* ------------------------------------------------------------------ */
/* Signed releases: kept in a "Releases and Contracts" folder in the   */
/* Story a person's files are in, made when there is one to put there. */
/* ------------------------------------------------------------------ */

const RELEASES_NAME = "Releases and Contracts";
// Marks these folders, so they can be renamed in Drive and still be found.
const RELEASES_KIND = "releases";

// One lookup per Story at a time, so two requests can't both make the folder.
const releasesLookups = new Map<string, Promise<string>>();

/** The Story's "Releases and Contracts" folder, made if it is not there yet. */
function releasesFolderIn(storyId: string): Promise<string> {
  let lookup = releasesLookups.get(storyId);
  if (!lookup) {
    lookup = (async () => {
      const found = (await foldersIn(storyId)).find(
        (f) => f.props.kind === RELEASES_KIND || f.name.trim() === RELEASES_NAME,
      );
      return found?.id ?? createFolder(RELEASES_NAME, storyId, { kind: RELEASES_KIND });
    })().finally(() => releasesLookups.delete(storyId));
    releasesLookups.set(storyId, lookup);
  }
  return lookup;
}

/**
 * Saves `text` as a Google Doc and returns its link. Someone who is not in a
 * Story yet has theirs wait in the main folder until they are added to one.
 */
export async function saveSignedRelease(
  email: string,
  name: string,
  text: string,
  /** Their Story, if their folder was only just made and Drive may not list it yet. */
  knownStoryId?: string,
): Promise<string> {
  let storyId = knownStoryId;
  if (!storyId) {
    const hit = await findUserFolder(email, { fresh: true });
    // Their folder may sit inside a root folder that was moved into a Story.
    storyId = hit ? ((await storyHolding(hit.storyId, await listStories()))?.id ?? hit.storyId) : undefined;
  }
  const parent = storyId ? await releasesFolderIn(storyId) : requireEnv("DRIVE_ROOT_FOLDER_ID");
  const res = await driveClient().files.create({
    requestBody: {
      name,
      mimeType: "application/vnd.google-apps.document",
      parents: [parent],
      appProperties: { releaseFor: email.toLowerCase() },
    },
    media: { mimeType: "text/plain", body: text },
    fields: "id,webViewLink",
    supportsAllDrives: true,
  });
  return res.data.webViewLink ?? `https://docs.google.com/document/d/${res.data.id}`;
}

/** Brings a person's signed releases to the Story they are in now. */
async function moveReleases(emails: string[], storyId: string): Promise<void> {
  const drive = driveClient();
  const whose = emails
    .map((email) => `appProperties has { key='releaseFor' and value='${q(email)}' }`)
    .join(" or ");
  const res = await drive.files.list({
    q: `trashed=false and (${whose})`,
    fields: "files(id,parents)",
    pageSize: 100,
    spaces: "drive",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  const releases = res.data.files ?? [];
  // Nobody gets an empty folder.
  if (releases.length === 0) return;
  const target = await releasesFolderIn(storyId);
  for (const file of releases) {
    if (file.parents?.includes(target)) continue;
    await drive.files.update({
      fileId: file.id!,
      addParents: target,
      removeParents: (file.parents ?? []).join(","),
      fields: "id",
      supportsAllDrives: true,
    });
  }
}

/* ------------------------------------------------------------------ */
/* Per-user folders: Story_N / "First Last", matched by owner email.   */
/* ------------------------------------------------------------------ */

/** `email` is how their folder spells it, which may differ from how they sign in. */
type FolderHit = { id: string; name: string; storyId: string; email?: string };

// Short-lived cache so each upload request does not re-query Drive.
const CACHE_MS = 30_000;
const folderCache = new Map<string, { at: number; value: FolderHit | null }>();
// Folders made a moment ago, which Drive may not list yet. Without this, two
// invites sent together could each decide the person has no folder.
const JUST_MADE_MS = 2 * 60_000;
const justMade = new Map<string, { at: number; value: FolderHit }>();

export function clearFolderCache(email?: string) {
  if (email) {
    folderCache.delete(canonicalEmail(email));
    justMade.delete(canonicalEmail(email));
  } else {
    folderCache.clear();
    justMade.clear();
  }
}

// One at a time per key, so two requests can't both decide something is missing and make it.
const queues = new Map<string, Promise<unknown>>();
function oneAtATime<T>(key: string, job: () => Promise<T>): Promise<T> {
  const run = (queues.get(key) ?? Promise.resolve()).catch(() => {}).then(job);
  queues.set(key, run);
  const done = () => {
    if (queues.get(key) === run) queues.delete(key);
  };
  run.then(done, done);
  return run;
}

async function queryUserFolder(email: string): Promise<FolderHit | null> {
  const drive = driveClient();
  const res = await drive.files.list({
    q: `mimeType='${FOLDER_MIME}' and trashed=false and appProperties has { key='ownerEmail' and value='${q(email)}' }`,
    fields: "files(id,name,parents,appProperties)",
    pageSize: 1,
    spaces: "drive",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  const f = res.data.files?.[0];
  if (f?.id) {
    return {
      id: f.id,
      name: f.name ?? "",
      storyId: f.parents?.[0] ?? "",
      email: f.appProperties?.ownerEmail,
    };
  }
  // A Gmail address can be spelled several ways. Their folder may use another.
  if (!isGmailAddress(email)) return null;
  const twin = (await listAssignments()).find((a) => sameEmail(a.email, email));
  return twin
    ? { id: twin.folderId, name: twin.folderName, storyId: twin.storyId, email: twin.email }
    : null;
}

/** The user's assigned folder, or null if the admin has not assigned them. */
export async function findUserFolder(
  rawEmail: string,
  opts: { fresh?: boolean } = {},
): Promise<FolderHit | null> {
  const email = rawEmail.toLowerCase();
  const key = canonicalEmail(email);
  const cached = folderCache.get(key);
  if (!opts.fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  const recent = justMade.get(key);
  const value =
    (await queryUserFolder(email)) ??
    (recent && Date.now() - recent.at < JUST_MADE_MS ? recent.value : null);
  folderCache.set(key, { at: Date.now(), value });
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
export function assignUser(
  user: UserIdentity,
  storyId: string,
  /** The Story, if it was only just made and may not be listed by Drive yet. */
  known?: Story,
  /** The user who is inviting them, when it is not an admin adding them. */
  invitedBy?: string,
): Promise<{ folderId: string; folderName: string; story: Story; moved: boolean }> {
  // However many times someone is added at once, or however their address is
  // spelled, they end up with one folder.
  return oneAtATime(`assign:${canonicalEmail(user.email)}`, () =>
    assignOne(user, storyId, known, invitedBy),
  );
}

async function assignOne(
  user: UserIdentity,
  storyId: string,
  known: Story | undefined,
  invitedBy: string | undefined,
): Promise<{ folderId: string; folderName: string; story: Story; moved: boolean }> {
  const email = user.email.toLowerCase();
  // `storyId` is a Story, or a root folder inside one (where a person's friends go).
  const story =
    known ??
    (await (async () => {
      const stories = await listStories();
      return stories.find((s) => s.id === storyId) ?? (await storyHolding(storyId, stories));
    })());
  if (!story) throw new AssignError("That Story folder was not found.");

  const drive = driveClient();
  const existing = await findUserFolder(email, { fresh: true });
  const own = folderNameFor({ ...user, email });
  // Someone invited as friends and family has no Story named for them, so their
  // own folder is the MemoryBank, and keeps that name if an admin moves it.
  const base =
    invitedBy || existing?.name.includes("'s MemoryBank") ? memoryBankName(own) : own;
  const appProperties = {
    // A folder keeps the spelling it was made with, so nothing already set up changes.
    ownerEmail: existing?.email || email,
    firstName: user.firstName.trim().slice(0, 50),
    lastName: user.lastName.trim().slice(0, 50),
    ...(invitedBy ? { invitedBy } : {}),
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
  justMade.set(canonicalEmail(email), {
    at: Date.now(),
    value: { id: folderId, name: folderName, storyId, email: appProperties.ownerEmail },
  });
  try {
    await moveReleases([...new Set([email, appProperties.ownerEmail])], story.id);
  } catch (err) {
    // They are in the Story either way; only the release is still in its old place.
    console.error("[drive] could not move the signed release", err);
  }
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
  const childFolders = async (parentId: string) =>
    (
      await drive.files.list({
        q: `'${q(parentId)}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`,
        fields: "files(id,name,appProperties)",
        pageSize: 1000,
        spaces: "drive",
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      })
    ).data.files ?? [];
  const perStory = await Promise.all(
    all.map(async (s) => {
      const kids = await childFolders(s.id);
      const person = (f: (typeof kids)[number], parentId: string): Assignment => ({
        email: f.appProperties!.ownerEmail,
        firstName: f.appProperties!.firstName ?? "",
        lastName: f.appProperties!.lastName ?? "",
        folderId: f.id!,
        folderName: f.name ?? "",
        storyId: s.id,
        storyName: s.name,
        parentId,
        homeStoryId: f.appProperties!.homeStory,
      });
      const direct = kids.filter((f) => f.id && f.appProperties?.ownerEmail).map((f) => person(f, s.id));
      // A root folder made for someone with "Add New" and then moved inside this
      // one in Drive. The people in it are still in this Story.
      const roots = kids.filter(
        (f) => f.id && !f.appProperties?.ownerEmail && f.appProperties?.rootFor,
      );
      const inner = (
        await Promise.all(
          roots.map(async (root) =>
            (await childFolders(root.id!))
              .filter((f) => f.id && f.appProperties?.ownerEmail)
              .map((f) => person(f, root.id!)),
          ),
        )
      ).flat();
      return [...direct, ...inner];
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
    const props = data.appProperties;
    const story =
      !data.trashed && data.mimeType === FOLDER_MIME && props?.ownerEmail
        ? await storyHolding(data.parents?.[0], stories)
        : null;
    if (story && props?.ownerEmail) {
      value = {
        email: props.ownerEmail,
        firstName: props.firstName ?? "",
        lastName: props.lastName ?? "",
        folderId,
        folderName: data.name ?? "",
        storyId: story.id,
        storyName: story.name,
        parentId: data.parents![0],
        homeStoryId: props.homeStory,
        invitedBy: props.invitedBy,
        friendsHidden: props.friendsHidden === "1",
      };
    }
  } catch (err) {
    if ((err as { code?: number | string }).code != 404) throw err;
  }
  personCache.set(folderId, { at: Date.now(), value });
  return value;
}

/** The people `email` invited who still have access. */
export async function listInvitees(email: string) {
  const res = await driveClient().files.list({
    q: `mimeType='${FOLDER_MIME}' and trashed=false and appProperties has { key='invitedBy' and value='${q(email.toLowerCase())}' }`,
    fields: "files(id,name,appProperties)",
    pageSize: 1000,
    spaces: "drive",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  return (res.data.files ?? [])
    .filter((f) => f.id && f.appProperties?.ownerEmail)
    .map((f) => ({
      folderId: f.id!,
      folderName: f.name ?? "",
      email: f.appProperties!.ownerEmail,
      firstName: f.appProperties!.firstName ?? "",
      lastName: f.appProperties!.lastName ?? "",
    }));
}

/** Admin action: hide or show someone's own Friends and Family list. */
export async function setFriendsHidden(folderId: string, hidden: boolean): Promise<void> {
  await driveClient().files.update({
    fileId: folderId,
    // Setting a property to null deletes it.
    requestBody: {
      appProperties: { friendsHidden: hidden ? "1" : null } as unknown as Record<string, string>,
    },
    fields: "id",
    supportsAllDrives: true,
  });
  personCache.delete(folderId);
}

/**
 * The root folders a person can be switched between: the one they are in, the
 * one they started in, and any that were added for them.
 */
export function rootFoldersOf(person: Assignment, stories: Story[]): Story[] {
  const email = person.email.toLowerCase();
  return stories.filter(
    (s) => s.id === person.storyId || s.id === person.homeStoryId || s.rootFor === email,
  );
}

/**
 * The name offered for someone's next root folder: "First Last's MemoryBank
 * (2)", (3)... Their first one counts as number 1.
 */
export function nextRootFolderName(person: Assignment, stories: Story[]): string {
  const owner = `${person.firstName} ${person.lastName}`.trim() || person.folderName;
  const base = memoryBankName(owner.replace(/[\u0000-\u001f\\/]/g, " ").slice(0, 100));
  // "MemoryBank(2)" typed in Drive counts the same as "MemoryBank (2)".
  const taken = (name: string) =>
    stories.some((s) => sameName(s.name.replace(/\s*\(/g, " ("), name));
  let n = 2;
  while (taken(`${base} (${n})`)) n++;
  return `${base} (${n})`;
}

/**
 * Makes another root folder for a person, called `typed` or else the next
 * numbered name. It does not move them.
 */
export async function addRootFolder(person: Assignment, typed = ""): Promise<Story> {
  const email = person.email.toLowerCase();
  const stories = await listStories();
  if (stories.some((s) => s.id === person.storyId && s.adminProject)) {
    throw new FolderError("Admins share the Admin Folder, so they don’t get extra folders.");
  }

  const name = cleanFolderName(typed) || nextRootFolderName(person, stories);
  // The app keeps these names for its own folders.
  const kept = [ADMIN_GROUP_NAME, ADMIN_FOLDER_NAME, SHARED_DOCS_NAME, "_ARCHIVE"];
  if (kept.some((taken) => sameName(name, taken))) {
    throw new FolderError("That name is used by MemoryBank. Try another.");
  }
  if (stories.some((s) => sameName(s.name, name))) {
    throw new FolderError("There’s already a folder with that name.");
  }

  // Remember where they started, so they can be switched back.
  if (!person.homeStoryId) {
    await driveClient().files.update({
      fileId: person.folderId,
      requestBody: { appProperties: { homeStory: person.storyId } },
      fields: "id",
      supportsAllDrives: true,
    });
    personCache.delete(person.folderId);
  }
  const id = await createFolder(name, requireEnv("DRIVE_ROOT_FOLDER_ID"), { rootFor: email });
  return { id, name, adminProject: false, rootFor: email };
}

/* ------------------------------------------------------------------ */
/* Admin uploads: what an admin adds to someone's MemoryBank is kept   */
/* in an "Admin Uploads" folder inside it, made the first time.        */
/* ------------------------------------------------------------------ */

export const ADMIN_UPLOADS_NAME = "Admin Uploads";
const ADMIN_UPLOADS_KIND = "admin-uploads";

const isAdminUploads = (name: string, props: Record<string, string>) =>
  props.kind === ADMIN_UPLOADS_KIND || sameName(name, ADMIN_UPLOADS_NAME);

// Folders made here, since Drive can take a few seconds to list a new one.
const madeUploads = new Map<string, string>();
const uploadLookups = new Map<string, Promise<string>>();

/** The "Admin Uploads" folders inside a MemoryBank. There is normally at most one. */
async function adminUploadFolders(folderId: string): Promise<string[]> {
  const found = (await foldersIn(folderId))
    .filter((f) => isAdminUploads(f.name, f.props))
    .map((f) => f.id);
  const made = madeUploads.get(folderId);
  if (!made || found.includes(made)) return found;
  // Not listed: either too new, or since removed or moved in Drive.
  try {
    const { data } = await driveClient().files.get({
      fileId: made,
      fields: "trashed,parents",
      supportsAllDrives: true,
    });
    if (!data.trashed && data.parents?.includes(folderId)) return [...found, made];
  } catch (err) {
    if ((err as { code?: number | string }).code != 404) throw err;
  }
  madeUploads.delete(folderId);
  return found;
}

/** Where an admin's upload to this MemoryBank goes. */
export function ensureAdminUploads(folderId: string): Promise<string> {
  // One lookup at a time, so files sent together can't each make the folder.
  let lookup = uploadLookups.get(folderId);
  if (!lookup) {
    lookup = (async () => {
      const [existing] = await adminUploadFolders(folderId);
      if (existing) return existing;
      const id = await createFolder(ADMIN_UPLOADS_NAME, folderId, { kind: ADMIN_UPLOADS_KIND });
      madeUploads.set(folderId, id);
      return id;
    })().finally(() => uploadLookups.delete(folderId));
    uploadLookups.set(folderId, lookup);
  }
  return lookup;
}

/** What admins have added to a MemoryBank. */
export async function listAdminUploads(folderId: string): Promise<DriveFileInfo[]> {
  const folders = await adminUploadFolders(folderId);
  return (await Promise.all(folders.map(listUserFiles))).flat();
}

/* ------------------------------------------------------------------ */
/* MemoryBank folders that are not one signed-up person's: the top     */
/* folders on the home page, and ownerless folders inside them.        */
/* ------------------------------------------------------------------ */

/** `parent` is the top folder it sits in, or null if it is one. */
export type Bank = { id: string; name: string; parent: Story | null };

/**
 * A folder any admin may open and add to. Never the Admin Folder or anything in
 * it, and never a folder that has an owner: those are reached through them.
 */
export async function findBank(id: string): Promise<Bank | null> {
  if (!/^[\w-]+$/.test(id)) return null;
  const stories = (await listStories()).filter((s) => !s.adminProject);
  const story = stories.find((s) => s.id === id);
  if (story) return { id, name: story.name, parent: null };
  try {
    const { data } = await driveClient().files.get({
      fileId: id,
      fields: "name,mimeType,parents,trashed,appProperties",
      supportsAllDrives: true,
    });
    const name = data.name ?? "Untitled";
    const props = data.appProperties ?? {};
    const parent = stories.find((s) => data.parents?.includes(s.id));
    if (!parent || data.trashed || data.mimeType !== FOLDER_MIME) return null;
    if (props.ownerEmail || isAdminUploads(name, props)) return null;
    return { id, name, parent };
  } catch (err) {
    if ((err as { code?: number | string }).code == 404) return null;
    throw err;
  }
}

/** The ownerless folders inside a top folder, such as a former user's. */
export async function listBankFolders(storyId: string): Promise<{ id: string; name: string }[]> {
  return (await foldersIn(storyId))
    .filter((f) => !f.props.ownerEmail && !isAdminUploads(f.name, f.props))
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
}

/**
 * Folders in a top folder that belong on the home page beside its people: ones
 * put there by hand in Drive, and ones left behind by someone who was removed.
 */
export async function listLooseFolders(storyId: string): Promise<{ id: string; name: string }[]> {
  return (await foldersIn(storyId))
    .filter(
      (f) =>
        !f.props.ownerEmail &&
        !isAdminUploads(f.name, f.props) &&
        f.props.kind !== RELEASES_KIND &&
        f.name.trim() !== RELEASES_NAME,
    )
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
}

/**
 * How many files have been uploaded to each top folder, counting every folder
 * inside it. Signed releases are made by the app, so they are not counted.
 */
export async function countStoryFiles(storyIds: string[]): Promise<Map<string, number>> {
  const drive = driveClient();
  const counts = new Map(storyIds.map((id) => [id, 0]));
  // Which top folder each folder seen so far is inside.
  const storyOf = new Map(storyIds.map((id) => [id, id]));

  const listChunk = async (parents: string[]): Promise<string[]> => {
    const found: string[] = [];
    let pageToken: string | undefined;
    do {
      const res = await drive.files.list({
        q: `(${parents.map((id) => `'${q(id)}' in parents`).join(" or ")}) and trashed=false`,
        fields: "nextPageToken,files(id,name,mimeType,parents,appProperties)",
        pageSize: 1000,
        pageToken,
        spaces: "drive",
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });
      for (const f of res.data.files ?? []) {
        const story = f.parents?.map((id) => storyOf.get(id)).find(Boolean);
        if (!f.id || !story) continue;
        if (f.mimeType === FOLDER_MIME) {
          if (f.appProperties?.kind === RELEASES_KIND || f.name?.trim() === RELEASES_NAME) continue;
          if (storyOf.has(f.id)) continue;
          storyOf.set(f.id, story);
          found.push(f.id);
        } else if (f.mimeType !== "application/vnd.google-apps.shortcut") {
          counts.set(story, counts.get(story)! + 1);
        }
      }
      pageToken = res.data.nextPageToken ?? undefined;
    } while (pageToken);
    return found;
  };

  // One level of folders at a time, many folders to a request.
  let level = storyIds;
  while (level.length > 0) {
    const chunks: string[][] = [];
    for (let i = 0; i < level.length; i += 40) chunks.push(level.slice(i, i + 40));
    level = (await Promise.all(chunks.map(listChunk))).flat();
  }
  return counts;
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

/** `findFileInFolder`, also looking in the folder's "Admin Uploads" when asked to. */
async function findFileInBank(folderId: string, fileId: string, withAdminUploads: boolean) {
  const direct = await findFileInFolder(folderId, fileId);
  if (direct || !withAdminUploads) return direct;
  for (const id of await adminUploadFolders(folderId)) {
    const file = await findFileInFolder(id, fileId);
    if (file) return file;
  }
  return null;
}

/**
 * The bytes of one file in the folder, to view or download. Google's own
 * documents have no file of their own, so they come out as PDFs.
 */
export async function fetchFileContent(
  folderId: string,
  fileId: string,
  range: string | null,
  { withAdminUploads = false } = {},
) {
  const file = await findFileInBank(folderId, fileId, withAdminUploads);
  return file ? readFile(file, range) : null;
}

/** The signed release at `link` (the one recorded in the sheet), as a PDF. */
export async function fetchRelease(link: string) {
  const id = /\/d\/([\w-]+)/.exec(link)?.[1];
  if (!id) return null;
  try {
    const { data } = await driveClient().files.get({
      fileId: id,
      fields: "id,name,mimeType,trashed",
      supportsAllDrives: true,
    });
    return !data.trashed && data.name?.startsWith("Release - ") ? readFile(data, null) : null;
  } catch (err) {
    if ((err as { code?: number | string }).code == 404) return null;
    throw err;
  }
}

/** The bytes of a file already known to be one the reader may have. */
export const openFile = (file: { id: string; name: string; mimeType: string }) =>
  readFile(file, null);

async function readFile(
  file: { id?: string | null; name?: string | null; mimeType?: string | null },
  range: string | null,
) {
  const mimeType = file.mimeType ?? "application/octet-stream";
  if (!file.id || !canDownload(mimeType)) return null;
  const asPdf = mimeType.startsWith("application/vnd.google-apps");
  const { token } = await ownerAuth().getAccessToken();
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${file.id}${
      asPdf ? "/export?mimeType=application%2Fpdf" : "?alt=media&supportsAllDrives=true"
    }`,
    { headers: { Authorization: `Bearer ${token}`, ...(range && !asPdf ? { Range: range } : {}) } },
  );
  if (!res.ok || !res.body) return null;
  const name = file.name ?? "file";
  return {
    name: asPdf ? `${name}.pdf` : name,
    mimeType: asPdf ? "application/pdf" : mimeType,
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
export async function fetchThumbnail(
  folderId: string,
  fileId: string,
  { withAdminUploads = false, large = false } = {},
) {
  const file = await findFileInBank(folderId, fileId, withAdminUploads);
  if (!file?.thumbnailLink) return null;
  // Drive's links end in the size wanted; the large one stands in for a preview.
  const url = new URL(large ? file.thumbnailLink.replace(/=s\d+$/, "=s1600") : file.thumbnailLink);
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

/** A file just added, as the upload alert describes it. */
export type NewUpload = {
  id: string;
  name: string;
  size: number | null;
  /** Already queued for, or included in, an alert. */
  alerted: boolean;
};

/**
 * Of `ids`, the files saved in `folderId` within the last hour, in the order
 * given. Anything else is left out, so the alert can only describe real,
 * fresh uploads to the folder the person was allowed to upload to.
 */
export async function findNewUploads(ids: string[], folderId: string): Promise<NewUpload[]> {
  const since = Date.now() - 60 * 60_000;
  const found = await Promise.all(
    ids.map(async (fileId): Promise<NewUpload | null> => {
      try {
        const { data } = await driveClient().files.get({
          fileId,
          fields: "name,size,parents,trashed,createdTime,appProperties",
          supportsAllDrives: true,
        });
        const fresh = Date.parse(data.createdTime ?? "") >= since;
        if (data.trashed || !fresh || !data.parents?.includes(folderId)) return null;
        return {
          id: fileId,
          name: data.name ?? "Untitled",
          size: data.size ? Number(data.size) : null,
          alerted: Boolean(data.appProperties?.alertState),
        };
      } catch (err) {
        if ((err as { code?: number | string }).code == 404) return null;
        throw err;
      }
    }),
  );
  return found.filter((f): f is NewUpload => f !== null);
}

// A Drive custom property may hold at most 124 bytes, key and value together.
function clipBytes(value: string, key: string, max = 124): string {
  let out = value;
  while (out && Buffer.byteLength(key + out) > max) out = out.slice(0, -1);
  return out;
}

/** Who uploaded a file waiting to be mentioned in the next hourly email, and where it went. */
export type UploadNote = { by: string; byName: string; into: string };

/**
 * Marks files so the next hourly email mentions them. The marks are hidden
 * properties on the files: nothing about a file's name or contents changes.
 */
export async function queueUploadAlerts(files: NewUpload[], note: UploadNote): Promise<void> {
  const drive = driveClient();
  const appProperties = {
    alertState: "pending",
    alertBy: clipBytes(note.by, "alertBy"),
    alertName: clipBytes(note.byName, "alertName"),
    alertInto: clipBytes(note.into, "alertInto"),
  };
  for (let i = 0; i < files.length; i += 10) {
    await Promise.all(
      files.slice(i, i + 10).map((f) =>
        drive.files.update({
          fileId: f.id,
          requestBody: { appProperties },
          fields: "id",
          supportsAllDrives: true,
        }),
      ),
    );
  }
}

/** A file waiting to be mentioned in the next hourly email. */
export type PendingUpload = NewUpload & { folderId: string; note: UploadNote };

/** The files marked by `queueUploadAlerts` and not yet emailed about (up to `limit`). */
export async function pendingUploadAlerts(limit = 500): Promise<PendingUpload[]> {
  const drive = driveClient();
  const out: PendingUpload[] = [];
  let pageToken: string | undefined;
  do {
    const res = await drive.files.list({
      q: "appProperties has { key='alertState' and value='pending' } and trashed=false",
      fields: "nextPageToken,files(id,name,size,parents,appProperties,createdTime)",
      orderBy: "createdTime",
      pageSize: 200,
      pageToken,
      spaces: "drive",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    for (const f of res.data.files ?? []) {
      const props = f.appProperties ?? {};
      const folderId = f.parents?.[0];
      if (!f.id || !folderId || !props.alertBy) continue;
      out.push({
        id: f.id,
        name: f.name ?? "Untitled",
        size: f.size ? Number(f.size) : null,
        alerted: true,
        folderId,
        note: { by: props.alertBy, byName: props.alertName ?? "", into: props.alertInto ?? "" },
      });
    }
    pageToken = out.length < limit ? (res.data.nextPageToken ?? undefined) : undefined;
  } while (pageToken);
  return out.slice(0, limit);
}

/**
 * Marks files as mentioned in an email. The mark stays (as "sent") so a later
 * report about the same file can't queue it again; the who and where are dropped.
 */
export async function markUploadAlertsSent(ids: string[]): Promise<void> {
  const drive = driveClient();
  for (let i = 0; i < ids.length; i += 10) {
    await Promise.all(
      ids.slice(i, i + 10).map((fileId) =>
        drive.files.update({
          fileId,
          requestBody: {
            // null deletes a property in Drive.
            appProperties: { alertState: "sent", alertBy: null, alertName: null, alertInto: null } as unknown as Record<string, string>,
          },
          fields: "id",
          supportsAllDrives: true,
        }),
      ),
    );
  }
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
