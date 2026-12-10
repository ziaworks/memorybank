import "server-only";
import { auth } from "@/auth";
import { findUserFolder } from "@/lib/drive";
import { hasSigned } from "@/lib/signup";

export type UserContext =
  | { status: "signed_out" }
  | { status: "needs_signup"; email: string }
  | { status: "not_assigned"; email: string }
  | { status: "ok"; email: string; folder: { id: string; name: string } };

/**
 * Resolves the signed-in user to the folder an admin assigned them.
 * Users who have not signed the release get "needs_signup", and users with no
 * assignment get "not_assigned". Neither can upload or list files.
 */
export async function getUserContext(): Promise<UserContext> {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) return { status: "signed_out" };
  if (!(await hasSigned(email))) return { status: "needs_signup", email };
  const folder = await findUserFolder(email);
  if (!folder) return { status: "not_assigned", email };
  return { status: "ok", email, folder: { id: folder.id, name: folder.name } };
}
