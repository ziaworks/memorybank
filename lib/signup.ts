import "server-only";
import {
  assignUser,
  ensureAdminProject,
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
  const at = signedAt.get(email);
  if (at && Date.now() - at < CACHE_MS) return true;
  const row = await findUserRow(email);
  if (!row?.["Release Link"]) return false;
  signedAt.set(email, Date.now());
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

type OwnFolder = { storyId: string; folderName: string };

// One at a time per person, so two requests can't both make a folder.
const making = new Map<string, Promise<OwnFolder>>();

/**
 * An admin's own MemoryBank: the folder they already have, or a new one in
 * their project folder. Admins don't wait for someone else to add them.
 */
export function ensureAdminMemoryBank(user: UserIdentity): Promise<OwnFolder> {
  const email = user.email.toLowerCase();
  let pending = making.get(email);
  if (!pending) {
    pending = (async () => {
      const existing = await findUserFolder(email, { fresh: true });
      if (existing) return { storyId: existing.storyId, folderName: existing.name };
      const project = await ensureAdminProject(user);
      const placed = await assignUser(user, project.id, project);
      await upsertUserRow({
        ...user,
        email,
        story: placed.story.name,
        folder: placed.folderName,
        status: "Active",
        role: "Admin",
        updatedBy: email,
      });
      return { storyId: placed.story.id, folderName: placed.folderName };
    })().finally(() => making.delete(email));
    making.set(email, pending);
  }
  return pending;
}

export type Signature = {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
};

/**
 * Saves a signed copy of the release to Drive, then records it in the sheet.
 * `admin` is their own MemoryBank, when the person signing is an admin.
 */
export async function completeSignup(who: Signature, admin?: OwnFolder): Promise<void> {
  const email = who.email.toLowerCase();
  const now = new Date().toISOString();
  const name = `${who.firstName} ${who.lastName}`;

  const document = [
    `${RELEASE_TITLE} (version ${RELEASE_VERSION})`,
    [
      `Signed electronically by: ${name}`,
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
    admin?.storyId,
  );

  await upsertUserRow({
    email,
    firstName: who.firstName,
    lastName: who.lastName,
    phone: who.phone,
    releaseLink,
    role: admin ? "Admin" : undefined,
    updatedBy: email,
  });
  signedAt.set(email, Date.now());
}
