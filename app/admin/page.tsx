import Link from "next/link";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import AdminPanel from "@/components/AdminPanel";
import PageShell, { navButton } from "@/components/PageShell";
import { isAdminEmail } from "@/lib/admin";
import { isAuthConfigured } from "@/lib/config";
import { isDriveConfigured, listAssignments, listStories, type Assignment, type Story } from "@/lib/drive";

export const dynamic = "force-dynamic";

export const metadata = { title: "Admin · MemoryBank" };

export default async function AdminPage() {
  if (!isAuthConfigured()) redirect("/login");
  const session = await auth();
  if (!session?.user?.email) redirect("/login");
  if (!isAdminEmail(session.user.email)) redirect("/");

  let stories: Story[] = [];
  let assignments: Assignment[] = [];
  let setupError: string | null = null;

  if (!isDriveConfigured()) {
    setupError = "Storage is not configured yet. Add the Drive environment variables (see README).";
  } else {
    try {
      stories = await listStories();
      assignments = await listAssignments(stories);
      if (stories.length === 0) {
        setupError = "No Story folders were found inside the MemoryBank root folder.";
      }
    } catch (err) {
      console.error("[admin] could not load Drive data", err);
      setupError =
        "We could not read the MemoryBank folder. Check that the owner account can edit it and that DRIVE_ROOT_FOLDER_ID is correct.";
    }
  }

  return (
    <PageShell>
      <header className="flex flex-col items-center text-center">
        <nav className="flex flex-wrap justify-center gap-3">
          <Link href="/" className={navButton}>
            Uploads
          </Link>
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/login" });
            }}
          >
            <button type="submit" className={navButton}>
              Sign out
            </button>
          </form>
        </nav>
        <h1 className="title mt-5 text-[clamp(2.4rem,7vw,4.5rem)] leading-[1.2]">Assign Users</h1>
        <p className="mt-3 max-w-2xl text-balance text-base leading-relaxed sm:text-lg">
          Choose which Story folder each person belongs to. People you have not assigned cannot add
          anything when they sign in.
        </p>
      </header>

      <main className="mt-6 sm:mt-8">
        {setupError ? (
          <div role="alert" className="panel mx-auto max-w-xl p-6 text-center text-danger">
            {setupError}
          </div>
        ) : (
          <AdminPanel stories={stories} assignments={assignments} />
        )}
      </main>
    </PageShell>
  );
}
