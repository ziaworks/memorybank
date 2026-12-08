import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import { isAuthConfigured } from "@/lib/config";
import { readLinkToken } from "@/lib/emailLink";

export const dynamic = "force-dynamic";
// The address holds a sign-in token, so it is not passed on to other sites.
// Not "no-referrer": that sends "Origin: null", which blocks the button below.
export const metadata: Metadata = {
  title: "Finish signing in | MemoryBank",
  referrer: "same-origin",
};

async function finish(form: FormData) {
  "use server";
  try {
    await signIn("email-link", { token: String(form.get("token") ?? ""), redirectTo: "/" });
  } catch (err) {
    if (err instanceof AuthError) redirect("/login/email?error=link");
    throw err; // the redirect after a successful sign-in
  }
}

/**
 * Where the emailed link lands. Signing in takes a button press because mail
 * scanners open links on their own.
 */
export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  if (!isAuthConfigured()) redirect("/login");
  const { token } = await searchParams;
  const who = await readLinkToken(token);
  if (!who) redirect("/login/email?error=link");

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-2*clamp(8px,1.4vw,16px))] w-full max-w-6xl flex-col px-5 py-6 sm:px-8 sm:py-8">
      <main className="mx-auto w-full max-w-md flex-1">
        <section className="panel">
          <h1 className="panel-head font-medium">Finish signing in</h1>
          <form action={finish} className="space-y-4 p-5 sm:p-6">
            <p className="text-base leading-relaxed">
              Sign in as <strong className="break-all">{who.email}</strong>?
            </p>
            <input type="hidden" name="token" value={token} />
            <button
              type="submit"
              className="min-h-12 w-full border-2 border-brown bg-orange-deep px-5 py-3 text-base font-semibold text-ink transition hover:bg-orange focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink"
            >
              Sign in
            </button>
            <p className="text-sm">
              <Link href="/login" className="underline underline-offset-4 hover:text-orange-ink">
                Not you? Back to sign in
              </Link>
            </p>
          </form>
        </section>
      </main>

      <footer className="mt-8 text-center text-lg font-semibold tracking-tight text-peach">
        MemoryBank
      </footer>
    </div>
  );
}
