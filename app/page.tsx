import Link from "next/link";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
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
  let setupError: string | null = null;

  if (!isDriveConfigured()) {
    setupError = "Storage is not configured yet. Add the Drive environment variables (see README).";
  } else {
    try {
      const ctx = await getUserContext();
      if (ctx.status === "ok") folderName = ctx.folder.name;
      else if (ctx.status === "not_assigned") notAssigned = true;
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

  const navBtn =
    "label flex min-h-11 items-center whitespace-nowrap border-2 border-orange px-4 py-2 transition hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink";

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-2*clamp(8px,1.4vw,16px))] w-full max-w-6xl flex-col px-5 py-6 sm:px-8 sm:py-8">
      {/* Narrow screens put the buttons above, so the headline gets the full width. */}
      <header className="flex flex-col-reverse gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-4">
        {/* Sized from this box's width (cqw) so the headline always fits on one line. */}
        <div className="@container min-w-0 lg:flex-1">
          <h1 className="title whitespace-nowrap text-[length:min(4.5rem,8.1cqw)] leading-[1.15]">
            See what memories can do.
          </h1>
        </div>
        <nav className="flex shrink-0 flex-wrap items-center justify-end gap-2 lg:pt-3">
          {admin && (
            <Link href="/admin" className={navBtn}>
              Admin
            </Link>
          )}
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/login" });
            }}
          >
            <button type="submit" className={navBtn}>
              Sign out
            </button>
          </form>
        </nav>
      </header>

      <p className="mt-4 max-w-3xl text-base leading-relaxed sm:text-lg">
        Welcome, <strong>{displayName}</strong>.{" "}
        {folderName ? (
          <>
            Add the photos, videos and files that matter to you. Everything lands safely in your
            own folder, <em>{folderName}</em>.
          </>
        ) : null}
      </p>

      <main className="mt-6 flex-1 sm:mt-8">
        {setupError ? (
          <div role="alert" className="panel p-6 text-danger">
            {setupError}
          </div>
        ) : notAssigned ? (
          <section className="panel max-w-xl">
            <h2 className="panel-head font-medium">Almost there</h2>
            <div className="space-y-3 p-5 text-base leading-relaxed">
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

      <footer className="mt-8 text-center text-lg font-semibold tracking-tight text-peach">
        MemoryBank
      </footer>
    </div>
  );
}
