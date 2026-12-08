import Link from "next/link";
import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import { isEmailSignInConfigured, missingAuthVars } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const missing = missingAuthVars();
  if (missing.length > 0) {
    console.error(`[login] sign-in is not configured; missing: ${missing.join(", ")}`);
  }
  const configured = missing.length === 0;
  if (configured) {
    const session = await auth();
    if (session?.user?.email) redirect("/");
  }
  const { error } = await searchParams;

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-2*clamp(8px,1.4vw,16px))] w-full max-w-6xl flex-col px-5 py-6 sm:px-8 sm:py-8">
      {/* Sized from this box's width (cqw) so the headline always fits on one line. */}
      <header className="@container">
        <h1 className="title whitespace-nowrap text-[length:min(7rem,8.1cqw)] leading-[1.15]">
          See what memories can do.
        </h1>
      </header>

      <p className="mt-5 max-w-2xl text-base leading-relaxed sm:text-lg">
        MemoryBank is a place to share the photos, videos and files that hold your memories.
        Sign in and you will get a private folder with your name on it.
      </p>

      <main className="mt-8 w-full max-w-md flex-1">
        <section className="panel">
          <h2 className="panel-head font-medium">Sign in</h2>
          <div className="p-5 sm:p-6">
            {!configured ? (
              <p role="alert" className="text-base leading-relaxed text-danger">
                Sign-in is not set up yet. The site owner needs to finish configuring it. Please
                check back soon.
              </p>
            ) : (
            <>
            {isEmailSignInConfigured() && (
              <Link
                href="/login/email"
                className="mb-3 flex min-h-12 w-full items-center justify-center gap-3 border-2 border-orange bg-cream px-5 py-3 text-base font-semibold text-orange-ink transition hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink"
              >
                <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="m3 7 9 6 9-6" />
                </svg>
                Sign in with email
              </Link>
            )}
            <form
              action={async () => {
                "use server";
                await signIn("google", { redirectTo: "/" });
              }}
            >
              <button
                type="submit"
                className="flex min-h-12 w-full items-center justify-center gap-3 border-2 border-brown bg-orange-deep px-5 py-3 text-base font-semibold text-ink transition hover:bg-orange focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink"
              >
                <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 rounded-full bg-cream p-0.5">
                  <path fill="#4285F4" d="M22.5 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.5c2-1.9 3.3-4.7 3.3-8z" />
                  <path fill="#34A853" d="M12 23c3 0 5.4-1 7.2-2.7l-3.5-2.7c-1 .7-2.2 1-3.7 1-2.8 0-5.2-1.9-6-4.5H2.4v2.8A11 11 0 0 0 12 23z" />
                  <path fill="#FBBC05" d="M6 14.1a6.600 6.600 0 0 1 0-4.200V7.100H2.400a11 11 0 0 0 0 9.800z" />
                  <path fill="#EA4335" d="M12 5.400c1.600 0 3 .6 4.100 1.600l3.100-3.100A11 11 0 0 0 2.400 7.100L6 9.900c.8-2.600 3.200-4.500 6-4.500z" />
                </svg>
                Sign in with Google
              </button>
            </form>
            </>
            )}
            {configured && error && (
              <p role="alert" className="mt-4 text-sm text-danger">
                Sign-in did not complete. Please try again.
              </p>
            )}
          </div>
        </section>
      </main>

      <footer className="mt-8 flex flex-col items-center">
        <span className="text-lg font-semibold tracking-tight text-peach">MemoryBank</span>
        {/* 7px: half the old size. The padding keeps it easy enough to tap. */}
        <Link
          href="/privacy"
          className="px-3 py-2 text-[0.4375rem] underline underline-offset-2 hover:text-orange-ink"
        >
          Privacy Policy
        </Link>
      </footer>
    </div>
  );
}
