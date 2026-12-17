import "server-only";
import { auth } from "@/auth";
import { findUserRow } from "@/lib/sheet";

const CACHE_MS = 10 * 60_000;
// Remembered, so a batch of files doesn't read the user database once per file.
const names = new Map<string, { at: number; value: string }>();

/**
 * What the signed-in person is called in file names: their name in the user
 * database, else the name they signed in with, else the start of their email.
 */
export async function uploaderName(email: string): Promise<string> {
  const hit = names.get(email);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  try {
    const row = await findUserRow(email);
    const value = `${row?.["First Name"] ?? ""} ${row?.["Last Name"] ?? ""}`.trim();
    if (value) {
      names.set(email, { at: Date.now(), value });
      return value;
    }
  } catch (err) {
    // A name is not worth failing an upload over.
    console.error("[uploader] could not read the user database", err);
  }
  const session = await auth();
  return session?.user?.name?.trim() || email.split("@")[0];
}

/** "IMG_1234.jpg" uploaded by Renata Garcia becomes "IMG_1234_Renata Garcia.jpg". */
export function withUploader(fileName: string, uploader: string): string {
  const name = uploader.replace(/[\u0000-\u001f\\/]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  if (!name) return fileName;
  const dot = fileName.lastIndexOf(".");
  // The extension stays last, so the file still opens.
  const hasExtension = dot > 0 && /^\.[A-Za-z0-9]{1,10}$/.test(fileName.slice(dot));
  const base = hasExtension ? fileName.slice(0, dot) : fileName;
  const extension = hasExtension ? fileName.slice(dot) : "";
  const suffix = `_${name}`;
  if (base.endsWith(suffix)) return fileName;
  return base.slice(0, 255 - suffix.length - extension.length) + suffix + extension;
}
