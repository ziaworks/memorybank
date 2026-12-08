import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import UploadPanel from "@/components/UploadPanel";
import { isDriveConfigured } from "@/lib/drive";
import { requireUserFolder } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await auth();
  if (!session?.user?.email) redirect("/login");

  let folderName: string | null = null;
  let setupError: string | null = null;
  if (!isDriveConfigured()) {
    setupError = "Storage is not configured yet. Add the Drive environment variables (see README).";
  } else {
    try {
      folderName = (await requireUserFolder())?.folder.name ?? null;
    } catch (err) {
      console.error("[home] could not prepare folder", err);
      setupError = "We could not reach Google Drive. Please try again in a moment.";
    }
  }

  const displayName =
    `${session.user.firstName} ${session.user.lastName}`.trim() || session.user.email;

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-2*clamp(8px,1.4vw,16px))] w-full max-w-6xl flex-col px-5 py-6 sm:px-8 sm:py-8">
      <header className="flex items-start justify-between gap-4">
        <h1 className="title text-[clamp(2.4rem,7vw,4.5rem)] leading-[1.02]">
          See what memories can do.
        </h1>
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/login" });
          }}
          className="shrink-0 pt-1 sm:pt-3"
        >
          <button
            type="submit"
            className="label min-h-11 whitespace-nowrap border-2 border-orange px-4 py-2 transition hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink"
          >
            Sign out
          </button>
        </form>
      </header>

      <p className="mt-4 max-w-3xl text-base leading-relaxed sm:text-lg">
        Welcome, <strong>{displayName}</strong>. Add the photos, videos and files that matter to you.
        {folderName ? (
          <>
            {" "}
            Everything lands safely in your own folder, <em>{folderName}</em>.
          </>
        ) : null}
      </p>

      <main className="mt-6 flex-1 sm:mt-8">
        {setupError ? (
          <div role="alert" className="panel p-6 text-danger">
            {setupError}
          </div>
        ) : (
          <UploadPanel />
        )}
      </main>

      <footer className="mt-8 text-lg font-semibold tracking-tight text-peach">MemoryBank</footer>
    </div>
  );
}
