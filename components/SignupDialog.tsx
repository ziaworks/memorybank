"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  AGREE_LINK_TEXT,
  AGREE_TEXT,
  RELEASE_PARAGRAPHS,
  RELEASE_TITLE,
} from "@/lib/release";

const primary =
  "flex min-h-12 w-full items-center justify-center border-2 border-brown bg-orange-deep px-5 py-3 text-base font-semibold text-ink transition hover:bg-orange focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink disabled:cursor-wait disabled:opacity-60";

const field =
  "mt-1 w-full border-2 border-orange bg-cream px-3 py-2.5 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink";

/** The pop-up shown until someone confirms their details and signs the release. */
export default function SignupDialog({
  email,
  firstName,
  lastName,
  signOutAction,
  backHref,
}: {
  email: string;
  firstName: string;
  lastName: string;
  signOutAction: () => Promise<void>;
  /** For admins, who have somewhere else to go without signing up. */
  backHref?: string;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState({ firstName, lastName, phone: "", agreed: false });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const busy = saving || refreshing;
  // The terms take the form's place in the same pop-up; Back returns to it.
  const [reading, setReading] = useState(false);
  const termsLink = useRef<HTMLButtonElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const wasReading = useRef(false);

  useEffect(() => {
    if (reading) {
      backButton.current?.focus({ preventScroll: true });
      dialog.current?.scrollTo(0, 0);
    } else if (wasReading.current) {
      termsLink.current?.focus();
    }
    wasReading.current = reading;
  }, [reading]);

  const open = () => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  };
  useEffect(open, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Something went wrong. Please try again.");
      }
      // The page re-renders without this pop-up.
      startRefresh(() => router.refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="signup-heading"
      // Signing is required, so Escape only ever leaves the terms.
      onCancel={(e) => {
        e.preventDefault();
        setReading(false);
      }}
      onClose={open}
      className="panel m-auto max-h-[calc(100dvh-2rem)] w-[min(28rem,calc(100%-1rem))] max-w-none text-ink backdrop:bg-ink/60"
    >
      <h2 id="signup-heading" className={`panel-head font-medium ${reading ? "text-base!" : ""}`}>
        {reading ? RELEASE_TITLE : "Sign up"}
      </h2>
      {reading && (
        <>
          <div className="space-y-4 px-4 py-4 text-base leading-relaxed sm:px-5">
            {RELEASE_PARAGRAPHS.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
          {/* Stays in view while the terms scroll behind it. */}
          <div className="sticky bottom-0 bg-cream px-3 py-3 sm:px-5">
            <button
              ref={backButton}
              type="button"
              onClick={() => setReading(false)}
              className={primary}
            >
              Back
            </button>
          </div>
        </>
      )}
      {/* Hidden rather than removed, so nothing typed is lost. */}
      <div hidden={reading}>
        <form onSubmit={submit} className="space-y-4 px-3 py-4 sm:p-5">
          <p className="text-center text-base leading-relaxed">
            Please confirm your details before you add any memories.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="label block">
              First name
              <input
                className={`${field} font-normal not-italic text-ink`}
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                autoComplete="given-name"
                maxLength={50}
                required
              />
            </label>
            <label className="label block">
              Last name
              <input
                className={`${field} font-normal not-italic text-ink`}
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                autoComplete="family-name"
                maxLength={50}
                required
              />
            </label>
          </div>
          <label className="label block">
            Email address
            <input
              type="email"
              className={`${field} bg-tint font-normal not-italic text-ink`}
              value={email}
              readOnly
              aria-describedby="signup-email-note"
            />
          </label>
          <p id="signup-email-note" className="-mt-2 text-sm text-ink/75">
            This is the email you signed in with.
          </p>
          <label className="label block">
            Phone number
            <input
              type="tel"
              className={`${field} font-normal not-italic text-ink`}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              autoComplete="tel"
              maxLength={30}
              required
            />
          </label>
          <div className="flex min-h-11 items-center gap-2">
            <input
              id="signup-agree"
              type="checkbox"
              className="h-5 w-5 shrink-0 accent-orange-ink"
              checked={form.agreed}
              onChange={(e) => setForm({ ...form, agreed: e.target.checked })}
              required
            />
            {/* The text shrinks with the pop-up so it always stays on one line. */}
            <div className="@container min-w-0 flex-1">
              <p className="whitespace-nowrap text-[length:min(1rem,4.6cqw)]">
                <label htmlFor="signup-agree">{AGREE_TEXT}</label>{" "}
                <button
                  ref={termsLink}
                  type="button"
                  onClick={() => setReading(true)}
                  className="underline underline-offset-4 hover:text-orange-ink focus-visible:outline-2 focus-visible:outline-orange-ink"
                >
                  {AGREE_LINK_TEXT}
                </button>
              </p>
            </div>
          </div>
          {error && (
            <p role="alert" className="border-2 border-danger px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className={primary}>
            {busy ? "Saving…" : "Agree and continue"}
          </button>
        </form>
        <div className="flex justify-center gap-4 pb-3">
          {backHref && (
            <Link href={backHref} className="label flex min-h-11 items-center px-3 text-sm hover:underline">
              All Stories
            </Link>
          )}
          <form action={signOutAction}>
            <button type="submit" className="label min-h-11 px-3 text-sm hover:underline">
              Sign Out
            </button>
          </form>
        </div>
      </div>
    </dialog>
  );
}
