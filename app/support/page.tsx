import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import PageShell from "@/components/PageShell";
import { allowSupportRequest, sendSupportRequest } from "@/lib/support";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign-in help | MemoryBank" };

async function send(form: FormData) {
  "use server";
  const field = (name: string, max: number) => String(form.get(name) ?? "").trim().slice(0, max);
  // A hidden box that people leave empty and simple bots fill in.
  if (field("website", 100)) redirect("/support?sent=1");

  const request = {
    name: field("name", 100),
    email: field("email", 254),
    phone: field("phone", 40),
    message: field("message", 2000),
  };
  if (!request.name && !request.email && !request.phone && !request.message) {
    redirect("/support?error=empty");
  }

  const head = await headers();
  const ip = head.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  if (!allowSupportRequest(ip)) redirect("/support?error=wait");

  let failed = false;
  try {
    await sendSupportRequest(request);
  } catch (err) {
    console.error("[support] could not send the help request", err);
    failed = true;
  }
  // redirect() works by throwing, so it stays outside the try.
  redirect(failed ? "/support?error=send" : "/support?sent=1");
}

const ERRORS: Record<string, string> = {
  empty: "Please fill in at least one of the boxes.",
  wait: "You sent a request a moment ago. Please wait a few minutes, then try again.",
  send: "We could not send your message. Please try again in a little while.",
};

const input =
  "mt-1 w-full border-2 border-orange bg-cream px-3 py-2.5 text-base font-normal not-italic text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink";

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; sent?: string }>;
}) {
  const { error, sent } = await searchParams;

  return (
    <PageShell centered>
      <main className="mx-auto w-full max-w-md">
        <section className="panel">
          <h1 className="panel-head font-medium">Sign-in help</h1>
          <div className="p-5 sm:p-6">
            {sent ? (
              <div className="space-y-3 text-center text-base leading-relaxed" role="status">
                <p className="label">Thank you.</p>
                <p>We got your message and will be in touch right away.</p>
              </div>
            ) : (
              <form action={send} className="space-y-4">
                <p className="text-center text-base leading-relaxed">
                  Tell us what went wrong and how to reach you, and we will call you right back.
                </p>
                <label className="label block">
                  Name
                  <input name="name" maxLength={100} autoComplete="name" className={input} />
                </label>
                <label className="label block">
                  Email address
                  <input name="email" type="email" maxLength={254} autoComplete="email" className={input} />
                </label>
                <label className="label block">
                  Phone number
                  <input name="phone" type="tel" maxLength={40} autoComplete="tel" className={input} />
                </label>
                <label className="label block">
                  Describe the issue
                  <textarea name="message" rows={5} maxLength={2000} className={input} />
                </label>
                {/* Hidden from people; a bot that fills it in is ignored. */}
                <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                  <label>
                    Website
                    <input name="website" tabIndex={-1} autoComplete="off" />
                  </label>
                </div>
                <button
                  type="submit"
                  className="min-h-12 w-full border-2 border-brown bg-orange-deep px-5 py-3 text-base font-semibold text-ink transition hover:bg-orange focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink"
                >
                  Send
                </button>
              </form>
            )}
            {error && ERRORS[error] && (
              <p role="alert" className="mt-4 text-center text-sm text-danger">
                {ERRORS[error]}
              </p>
            )}
            <p className="mt-5 text-center text-sm">
              <Link href="/login" className="underline underline-offset-4 hover:text-orange-ink">
                Back To Sign In
              </Link>
            </p>
          </div>
        </section>
      </main>
    </PageShell>
  );
}
