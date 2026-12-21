import { canonicalEmail } from "@/lib/email";
import "server-only";
import {
  assignUser,
  ensureAdminFolder,
  ensurePersonStory,
  findUserFolder,
  saveSignedRelease,
  type UserIdentity,
} from "@/lib/drive";
import {
  AGREE_LINK_TEXT,
  AGREE_TEXT,
  RELEASE_PARAGRAPHS,
  RELEASE_TITLE,
  RELEASE_VERSION,
} from "@/lib/release";
import { findUserRow, upsertUserRow } from "@/lib/sheet";

/**
 * Someone has signed up once their row in the user database has a Release Link.
 * Clearing that cell makes the app ask them again.
 */

// Only "yes" is remembered, so a new signature takes effect immediately.
const CACHE_MS = 5 * 60_000;
const signedAt = new Map<string, number>();

export async function hasSigned(rawEmail: string): Promise<boolean> {
  const email = rawEmail.toLowerCase();
  const key = canonicalEmail(email);
  const at = signedAt.get(key);
  if (at && Date.now() - at < CACHE_MS) return true;
  const row = await findUserRow(email);
  if (!row?.["Release Link"]) return false;
  signedAt.set(key, Date.now());
  return true;
}

/**
 * The name to fill into the sign-up form: the one their portal was set up with
 * (written to the sheet when an admin assigned them), or else their sign-in name.
 */
export async function signupName(
  email: string,
  signIn: { firstName?: string | null; lastName?: string | null },
): Promise<{ firstName: string; lastName: string }> {
  const row = await findUserRow(email);
  const portal = { firstName: row?.["First Name"] ?? "", lastName: row?.["Last Name"] ?? "" };
  if (portal.firstName || portal.lastName) return portal;
  return { firstName: signIn.firstName ?? "", lastName: signIn.lastName ?? "" };
}

type OwnFolder = { storyId: string; folderName: string; role: "Admin" | "Viewer" };

// One at a time per person, so two requests can't both make a folder.
const making = new Map<string, Promise<OwnFolder>>();

/**
 * An admin's or a viewer's own MemoryBank: the folder they already have, or a
 * new one. An admin's is made in the Admin Folder, a viewer's in the main folder
 * like a user's. Neither waits for someone else to add them.
 */
export function ensureOwnMemoryBank(
  user: UserIdentity,
  role: OwnFolder["role"],
): Promise<OwnFolder> {
  const email = user.email.toLowerCase();
  const key = canonicalEmail(email);
  let pending = making.get(key);
  if (!pending) {
    pending = (async () => {
      const existing = await findUserFolder(email, { fresh: true });
      if (existing) return { storyId: existing.storyId, folderName: existing.name, role };
      const home = role === "Admin" ? await ensureAdminFolder() : await ensurePersonStory(user);
      const placed = await assignUser(user, home.id, home);
      await upsertUserRow({
        ...user,
        email,
        story: placed.story.name,
        folder: placed.folderName,
        status: "Active",
        role,
        updatedBy: email,
      });
      return { storyId: placed.story.id, folderName: placed.folderName, role };
    })().finally(() => making.delete(key));
    making.set(key, pending);
  }
  return pending;
}

export type Signature = {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  /** The name they typed when signing, if it differs from the one on file. */
  signedAs?: string;
};

/**
 * Saves a signed copy of the release to Drive, then records it in the sheet.
 * `own` is their MemoryBank, when the person signing is an admin or a viewer.
 */
export async function completeSignup(who: Signature, own?: OwnFolder): Promise<void> {
  const email = who.email.toLowerCase();
  const now = new Date().toISOString();
  const name = `${who.firstName} ${who.lastName}`;

  const document = [
    `${RELEASE_TITLE} (version ${RELEASE_VERSION})`,
    [
      `Signed electronically by: ${who.signedAs ?? name}`,
      ...(who.signedAs ? [`Name on file: ${name}`] : []),
      `Email: ${email}`,
      `Phone: ${who.phone}`,
      `Signed at (UTC): ${now}`,
      `They ticked "${AGREE_TEXT} ${AGREE_LINK_TEXT}".`,
    ].join("\n"),
    ...RELEASE_PARAGRAPHS,
  ].join("\n\n");

  const releaseLink = await saveSignedRelease(
    email,
    `Release - ${name} (${email}) - ${now.slice(0, 10)}`,
    document,
    own?.storyId,
  );

  await upsertUserRow({
    email,
    firstName: who.firstName,
    lastName: who.lastName,
    phone: who.phone,
    releaseLink,
    role: own?.role,
    updatedBy: email,
  });
  signedAt.set(email, Date.now());
}
