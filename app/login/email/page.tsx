import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isEmailSignInConfigured } from "@/lib/config";
import {
  allowSend,
  createLinkToken,
  LINK_MINUTES,
  sendSignInEmail,
  siteOrigin,
} from "@/lib/emailLink";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in with email | MemoryBank" };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function sendLink(form: FormData) {
  "use server";
  if (!isEmailSignInConfigured()) redirect("/login");

  const field = (name: string) => String(form.get(name) ?? "").trim();
  const firstName = field("firstName").slice(0, 50);
  const lastName = field("lastName").slice(0, 50);
  const email = field("email").toLowerCase();
  if (!firstName || !lastName || email.length > 254 || !EMAIL_RE.test(email)) {
    redirect("/login/email?error=details");
  }

  const head = await headers();
  const ip = head.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  if (!allowSend(email, ip)) redirect("/login/email?error=wait");

  let failed = false;
  try {
    const token = await createLinkToken({ email, firstName, lastName });
    const url = `${siteOrigin(head.get("host"))}/login/email/verify?token=${encodeURIComponent(token)}`;
    await sendSignInEmail(email, url);
  } catch (err) {
    console.error("[login/email] could not send the sign-in link", err);
    failed = true;
  }
  // redirect() works by throwing, so it stays outside the try.
  redirect(failed ? "/login/email?error=send" : "/login/email?sent=1");
}

const ERRORS: Record<string, string> = {
  details: "Enter your first name, last name and a valid email address.",
  wait: "A link was requested a moment ago. Wait a minute, then try again.",
  send: "We could not send the email. Please try again, or sign in with Google.",
  link: "That sign-in link has expired or is not valid. Request a new one.",
};

const input =
  "mt-1 w-full border-2 border-orange bg-cream px-3 py-2.5 text-base font-normal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink";

export default async function EmailSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; sent?: string }>;
}) {
  if (!isEmailSignInConfigured()) redirect("/login");
  const session = await auth();
  if (session?.user?.email) redirect("/");
  const { error, sent } = await searchParams;

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-2*clamp(8px,1.4vw,16px))] w-full max-w-6xl flex-col px-5 py-6 sm:px-8 sm:py-8">
      <main className="mx-auto w-full max-w-md flex-1">
        <section className="panel">
          <h1 className="panel-head font-medium">Sign in with email</h1>
          <div className="p-5 sm:p-6">
            {sent ? (
              <div className="space-y-3 text-base leading-relaxed" role="status">
                <p className="label">Check your email.</p>
                <p>
                  We sent you a sign-in link. It works for {LINK_MINUTES} minutes. If you do not see
                  it, check your spam folder.
                </p>
              </div>
            ) : (
              <form action={sendLink} className="space-y-4">
                <label className="block text-sm font-semibold">
                  First name
                  <input name="firstName" required maxLength={50} autoComplete="given-name" className={input} />
                </label>
                <label className="block text-sm font-semibold">
                  Last name
                  <input name="lastName" required maxLength={50} autoComplete="family-name" className={input} />
                </label>
                <label className="block text-sm font-semibold">
                  Email
                  <input name="email" type="email" required maxLength={254} autoComplete="email" className={input} />
                </label>
                <button
                  type="submit"
                  className="min-h-12 w-full border-2 border-brown bg-orange-deep px-5 py-3 text-base font-semibold text-ink transition hover:bg-orange focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink"
                >
                  Email me a sign-in link
                </button>
              </form>
            )}
            {error && ERRORS[error] && (
              <p role="alert" className="mt-4 text-sm text-danger">
                {ERRORS[error]}
              </p>
            )}
            <p className="mt-5 text-sm">
              <Link href="/login" className="underline underline-offset-4 hover:text-orange-ink">
                Back to sign in
              </Link>
            </p>
          </div>
        </section>
      </main>

      <footer className="mt-8 text-center text-lg font-semibold tracking-tight text-peach">
        MemoryBank
      </footer>
    </div>
  );
}
