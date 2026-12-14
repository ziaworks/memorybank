"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import InviteButton from "@/components/InviteButton";
import { field, focusRing, messageOf, postJson, primaryButton } from "@/components/ui";

export type StoryOption = { id: string; name: string; adminProject?: boolean };
export type PersonDraft = { firstName: string; lastName: string; email: string };

/** Pop-up where an admin adds a regular user or another admin. */
export default function AddUserDialog({
  stories,
  person,
  onClose,
}: {
  stories: StoryOption[];
  /** Fills the form in for someone who is already known. */
  person?: PersonDraft;
  onClose: () => void;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState({
    firstName: person?.firstName ?? "",
    lastName: person?.lastName ?? "",
    email: person?.email ?? "",
    storyId: "",
  });
  const [asAdmin, setAsAdmin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Someone added whose invitation didn't go out, so it can be sent again.
  const [unsent, setUnsent] = useState<string | null>(null);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setUnsent(null);
    setSaving(true);
    try {
      // "User" sends no role, so adding an existing admin to a Story keeps them an admin.
      const r = await postJson("/api/admin/assign", {
        ...form,
        // With no Story picked, a user gets a new folder; an admin goes in the Admin Folder.
        storyId: form.storyId || (asAdmin ? "" : "new"),
        ...(asAdmin ? { role: "admin" } : {}),
      });
      const name = `${form.firstName} ${form.lastName}`.trim();
      const email = form.email.trim().toLowerCase();
      let invited: string;
      try {
        await postJson("/api/admin/invite", { email });
        invited = `Invite sent to ${email}.`;
      } catch (err) {
        invited = `The invite did not send: ${messageOf(err)}`;
        setUnsent(email);
      }
      const summary = [
        asAdmin ? `${name} is now an admin.` : "",
        r.storyName ? `${name} was added to ${r.storyName}.` : "",
        r.sheetWarning ?? "",
        invited,
      ];
      setMsg({ ok: true, text: summary.filter(Boolean).join(" ") });
      setForm({ firstName: "", lastName: "", email: "", storyId: form.storyId });
      router.refresh();
    } catch (err) {
      setMsg({ ok: false, text: messageOf(err) });
    } finally {
      setSaving(false);
    }
  }

  const choice = (on: boolean) =>
    `flex min-h-11 cursor-pointer items-center justify-center border-2 border-orange font-bold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-orange-ink ${
      on ? "bg-orange-deep text-ink" : "text-orange-ink hover:bg-tint"
    }`;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="add-user-heading"
      onClose={onClose}
      className="panel m-auto max-h-[calc(100dvh-2rem)] w-[min(28rem,calc(100%-1rem))] max-w-none text-left text-ink backdrop:bg-ink/60"
    >
      <h2 id="add-user-heading" className="panel-head font-medium">
        Add New User
      </h2>
      <form onSubmit={submit} className="space-y-4 px-3 py-4 sm:p-5">
        <fieldset>
          <legend className="label mb-1">Add as</legend>
          <div className="grid grid-cols-2 gap-3">
            {[false, true].map((admin) => (
              <label key={String(admin)} className={choice(asAdmin === admin)}>
                <input
                  type="radio"
                  name="role"
                  className="sr-only"
                  checked={asAdmin === admin}
                  onChange={() => setAsAdmin(admin)}
                />
                {admin ? "Admin" : "User"}
              </label>
            ))}
          </div>
          {asAdmin && (
            <p className="mt-2 text-sm leading-relaxed">
              Admins can see every Story and users&rsquo; files, and can add or remove people. They
              share the Admin Folder, and their own MemoryBank is private to them.
            </p>
          )}
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="label block">
            First name
            <input
              className={`${field} mt-1 font-normal not-italic`}
              value={form.firstName}
              onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              autoComplete="off"
              maxLength={50}
              required
            />
          </label>
          <label className="label block">
            Last name
            <input
              className={`${field} mt-1 font-normal not-italic`}
              value={form.lastName}
              onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              autoComplete="off"
              maxLength={50}
              required
            />
          </label>
        </div>
        <label className="label block">
          Sign-in email
          <input
            type="email"
            className={`${field} mt-1 font-normal not-italic`}
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="name@example.com"
            autoComplete="off"
            required
          />
        </label>
        <label className="label block">
          Story
          <select
            className={`${field} mt-1 font-normal not-italic`}
            value={form.storyId}
            onChange={(e) => setForm({ ...form, storyId: e.target.value })}
          >
            <option value="">
              {asAdmin ? "Admin Folder" : "A new MemoryBank for them"}
            </option>
            {stories.filter((s) => !s.adminProject).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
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
        {unsent && (
          <InviteButton key={unsent} email={unsent} className={`${primaryButton} bg-cream!`} />
        )}
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? "Adding and inviting…" : "Add and Invite New User"}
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
