"use client";

import { useEffect, useRef, useState } from "react";
import { field, focusRing, messageOf, postJson, primaryButton } from "@/components/ui";
import type { Friend } from "@/lib/friends";

const EMPTY = { firstName: "", lastName: "", email: "" };

/**
 * Pop-up where a user invites a friend or family member. There is nothing to
 * choose: they always join the inviter's Story.
 */
export default function InviteFriendDialog({
  onInvited,
  onClose,
}: {
  onInvited: (friend: Friend) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setSending(true);
    try {
      const r = await postJson("/api/friends", form);
      const name = `${form.firstName} ${form.lastName}`.trim();
      setMsg({
        ok: true,
        text: r.emailed
          ? `Invite sent to ${name}.`
          : `${name} was added, but the email didn’t send. Use “Send invite again” in your list.`,
      });
      onInvited({
        folderId: r.folderId ?? "",
        email: form.email.trim().toLowerCase(),
        name,
        joined: false,
        fileCount: 0,
      });
      setForm(EMPTY);
    } catch (err) {
      setMsg({ ok: false, text: messageOf(err) });
    } finally {
      setSending(false);
    }
  }

  const input = (key: keyof typeof EMPTY, label: string, type = "text") => (
    <label className="label block">
      {label}
      <input
        type={type}
        className={`${field} mt-1 font-normal not-italic`}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        autoComplete="off"
        maxLength={type === "email" ? 100 : 50}
        required
      />
    </label>
  );

  return (
    <dialog
      ref={dialog}
      aria-labelledby="invite-friend-heading"
      onClose={onClose}
      className="panel m-auto max-h-[calc(100dvh-2rem)] w-[min(28rem,calc(100%-1rem))] max-w-none text-left text-ink backdrop:bg-ink/60"
    >
      <h2 id="invite-friend-heading" className="panel-head font-medium">
        Invite Friends &amp; Family
      </h2>
      <form onSubmit={submit} className="space-y-4 px-3 py-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          {input("firstName", "First name")}
          {input("lastName", "Last name")}
        </div>
        {input("email", "Their email", "email")}
        {msg && (
          <p
            role={msg.ok ? "status" : "alert"}
            className={`border-2 px-3 py-2 text-sm [overflow-wrap:anywhere] ${
              msg.ok ? "border-orange" : "border-danger text-danger"
            }`}
          >
            {msg.text}
          </p>
        )}
        <button type="submit" disabled={sending} className={primaryButton}>
          {sending ? "Sending…" : "Send invite"}
        </button>
      </form>
      <div className="pb-3 text-center">
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          className={`label min-h-11 px-3 text-sm hover:underline ${focusRing}`}
        >
          Close
        </button>
      </div>
    </dialog>
  );
}
