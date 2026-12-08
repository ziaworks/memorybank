import "server-only";
import { auth } from "@/auth";
import { ensureUserFolder, type UserIdentity } from "@/lib/drive";

/** Returns the signed-in user and their Drive folder, or null if signed out. */
export async function requireUserFolder(): Promise<{
  user: UserIdentity;
  folder: { id: string; name: string };
} | null> {
  const session = await auth();
  const email = session?.user?.email;
  if (!session || !email) return null;
  const user: UserIdentity = {
    email,
    firstName: session.user.firstName,
    lastName: session.user.lastName,
  };
  const folder = await ensureUserFolder(user);
  return { user, folder };
}
