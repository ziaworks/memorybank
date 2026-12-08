import "server-only";
import { auth } from "@/auth";
import { findUserFolder } from "@/lib/drive";

export type UserContext =
  | { status: "signed_out" }
  | { status: "not_assigned"; email: string }
  | { status: "ok"; email: string; folder: { id: string; name: string } };

/**
 * Resolves the signed-in user to the folder an admin assigned them.
 * Users with no assignment get "not_assigned" and cannot upload or list files.
 */
export async function getUserContext(): Promise<UserContext> {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) return { status: "signed_out" };
  const folder = await findUserFolder(email);
  if (!folder) return { status: "not_assigned", email };
  return { status: "ok", email, folder: { id: folder.id, name: folder.name } };
}
