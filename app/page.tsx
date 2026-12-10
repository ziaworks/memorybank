import Link from "next/link";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import Headline from "@/components/Headline";
import PageShell, { navButton } from "@/components/PageShell";
import SignupDialog from "@/components/SignupDialog";
import UploadPanel from "@/components/UploadPanel";
import { isAdminEmail } from "@/lib/admin";
import { isAuthConfigured } from "@/lib/config";
import { isDriveConfigured } from "@/lib/drive";
import { getUserContext } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!isAuthConfigured()) redirect("/login");
  const session = await auth();
  if (!session?.user?.email) redirect("/login");

  const admin = isAdminEmail(session.user.email);
  let folderName: string | null = null;
  let notAssigned = false;
  let needsSignup = false;
  let setupError: string | null = null;

  if (!isDriveConfigured()) {
    setupError = "Storage is not configured yet. Add the Drive environment variables (see README).";
  } else {
    try {
      const ctx = await getUserContext();
      if (ctx.status === "ok") folderName = ctx.folder.name;
      else if (ctx.status === "not_assigned") notAssigned = true;
      else if (ctx.status === "needs_signup") needsSignup = true;
    } catch (err) {
      console.error("[home] could not look up folder", err);
      setupError = "We could not reach Google Drive. Please try again in a moment.";
    }
  }

  // Don't rely on the session typing: skip missing parts instead of printing "undefined".
  const displayName =
    [session.user.firstName, session.user.lastName]
      .filter((part): part is string => typeof part === "string" && part.trim() !== "")
      .join(" ") || session.user.email;

  async function signOutAction() {
    "use server";
    await signOut({ redirectTo: "/login" });
  }

  return (
    <PageShell>
      <header className="flex flex-col items-center text-center">
        <nav className="flex flex-wrap justify-center gap-3">
          {admin && (
            <Link href="/admin" className={navButton}>
              Admin
            </Link>
          )}
          <form action={signOutAction}>
            <button type="submit" className={navButton}>
              Sign out
            </button>
          </form>
        </nav>
        <div className="mt-5 w-full">
          <Headline size="page" />
        </div>
        <p className="mt-3 max-w-2xl text-balance text-base leading-relaxed [overflow-wrap:anywhere] sm:text-lg">
          Welcome, <strong>{displayName}</strong>.{" "}
          {folderName ? (
            <>
              Add the photos, videos and files that matter to you. Everything lands safely in your
              own folder, <em>{folderName}</em>.
            </>
          ) : null}
        </p>
      </header>

      <main className="mt-6 sm:mt-8">
        {setupError ? (
          <div role="alert" className="panel mx-auto max-w-xl p-6 text-center text-danger">
            {setupError}
          </div>
        ) : needsSignup ? (
          <SignupDialog
            email={session.user.email}
            firstName={session.user.firstName ?? ""}
            lastName={session.user.lastName ?? ""}
            signOutAction={signOutAction}
          />
        ) : notAssigned ? (
          <section className="panel mx-auto max-w-xl">
            <h2 className="panel-head font-medium">Almost there</h2>
            <div className="space-y-3 p-5 text-center text-base leading-relaxed [overflow-wrap:anywhere] sm:p-6">
              <p>
                Your account (<strong>{session.user.email}</strong>) has not been set up for a
                folder yet, so uploading is turned off.
              </p>
              <p>Please contact the MemoryBank team and ask them to assign this email.</p>
              {admin && (
                <p>
                  You are an admin:{" "}
                  <Link href="/admin" className="label underline underline-offset-4">
                    open the admin page
                  </Link>
                  .
                </p>
              )}
            </div>
          </section>
        ) : (
          <UploadPanel />
        )}
      </main>
    </PageShell>
  );
}
