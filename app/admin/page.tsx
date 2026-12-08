import Link from "next/link";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import AdminPanel from "@/components/AdminPanel";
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
    <div className="mx-auto flex min-h-[calc(100dvh-2*clamp(8px,1.4vw,16px))] w-full max-w-6xl flex-col px-5 py-6 sm:px-8 sm:py-8">
      <header className="flex items-start justify-between gap-4">
        <h1 className="title text-[clamp(2.4rem,7vw,4.5rem)] leading-[1.02]">Assign users.</h1>
        <nav className="flex shrink-0 flex-wrap items-center justify-end gap-2 pt-1 sm:pt-3">
          <Link
            href="/"
            className="label flex min-h-11 items-center whitespace-nowrap border-2 border-orange px-4 py-2 transition hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink"
          >
            Uploads
          </Link>
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/login" });
            }}
          >
            <button
              type="submit"
              className="label min-h-11 whitespace-nowrap border-2 border-orange px-4 py-2 transition hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink"
            >
              Sign out
            </button>
          </form>
        </nav>
      </header>

      <p className="mt-4 max-w-3xl text-base leading-relaxed sm:text-lg">
        Choose which Story folder each person belongs to. People you have not assigned cannot add
        anything when they sign in.
      </p>

      <main className="mt-6 flex-1 sm:mt-8">
        {setupError ? (
          <div role="alert" className="panel p-6 text-danger">
            {setupError}
          </div>
        ) : (
          <AdminPanel stories={stories} assignments={assignments} />
        )}
      </main>

      <footer className="mt-8 text-center text-lg font-semibold tracking-tight text-peach">
        MemoryBank
      </footer>
    </div>
  );
}
