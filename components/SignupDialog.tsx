"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { RELEASE_TITLE } from "@/lib/release";

const field =
  "mt-1 w-full border-2 border-orange bg-cream px-3 py-2.5 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink";

/** The pop-up shown until someone confirms their details and signs the release. */
export default function SignupDialog({
  email,
  firstName,
  lastName,
  signOutAction,
}: {
  email: string;
  firstName: string;
  lastName: string;
  signOutAction: () => Promise<void>;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState({ firstName, lastName, phone: "", agreed: false });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const busy = saving || refreshing;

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
      // Signing is required, so Escape does not dismiss it.
      onCancel={(e) => e.preventDefault()}
      onClose={open}
      className="panel m-auto max-h-[calc(100dvh-2rem)] w-[min(28rem,calc(100%-2rem))] max-w-none text-ink backdrop:bg-ink/60"
    >
      <h2 id="signup-heading" className="panel-head font-medium">
        Sign up
      </h2>
      <form onSubmit={submit} className="space-y-4 p-4 sm:p-5">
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
        <div className="flex items-start gap-3">
          <input
            id="signup-agree"
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0 accent-orange-ink"
            checked={form.agreed}
            onChange={(e) => setForm({ ...form, agreed: e.target.checked })}
            required
          />
          <label htmlFor="signup-agree" className="text-base leading-relaxed">
            I have read and agree to the{" "}
            <a
              href="/release"
              target="_blank"
              rel="noopener"
              className="underline underline-offset-4 hover:text-orange-ink"
            >
              {RELEASE_TITLE}
            </a>
            .
          </label>
        </div>
        {error && (
          <p role="alert" className="border-2 border-danger px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="flex min-h-12 w-full items-center justify-center border-2 border-brown bg-orange-deep px-5 py-3 text-base font-semibold text-ink transition hover:bg-orange focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink disabled:cursor-wait disabled:opacity-60"
        >
          {busy ? "Saving…" : "Agree and continue"}
        </button>
      </form>
      <form action={signOutAction} className="pb-3 text-center">
        <button type="submit" className="label min-h-11 px-3 text-sm hover:underline">
          Sign out
        </button>
      </form>
    </dialog>
  );
}
