import "server-only";
import { saveSignedRelease } from "@/lib/drive";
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

export type Signature = {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
};

/** Saves a signed copy of the release to Drive, then records it in the sheet. */
export async function completeSignup(who: Signature): Promise<void> {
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
  );

  await upsertUserRow({
    email,
    firstName: who.firstName,
    lastName: who.lastName,
    phone: who.phone,
    releaseLink,
    updatedBy: email,
  });
  signedAt.set(email, Date.now());
}
