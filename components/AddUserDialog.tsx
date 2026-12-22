"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import InviteButton from "@/components/InviteButton";
import { field, focusRing, messageOf, postJson, primaryButton } from "@/components/ui";

export type StoryOption = { id: string; name: string; adminProject?: boolean };
export type PersonDraft = { firstName: string; lastName: string; email: string };

type Role = "user" | "viewer" | "admin";

const ROLES: Record<Role, { label: string; heading: string; about: string }> = {
  user: { label: "User", heading: "User Added", about: "" },
  viewer: {
    label: "Viewer",
    heading: "Viewer Added",
    about:
      "Viewers can see what admins see, and view and download files. They can make a MemoryBank of their own, but can’t change anything else.",
  },
  admin: {
    label: "Admin",
    heading: "Admin Added",
    about:
      "Admins can see every Story and users’ files, and can add or remove people. They share the Admin Folder, and their own MemoryBank is private to them.",
  },
};

type Added = {
  email: string;
  role: Role;
  summary: string;
  /** Why the invite email didn't go out, if it didn't. */
  inviteError: string | null;
};

/** Pop-up where an admin adds a regular user, a viewer or another admin. */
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
  const [role, setRole] = useState<Role>("user");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Who was just added. While this is set it is shown in place of the form.
  const [added, setAdded] = useState<Added | null>(null);
  const [copied, setCopied] = useState(false);
  // Waiting for the admin to say they are sure a new MemoryBank should be made.
  const [confirmNew, setConfirmNew] = useState(false);
  const link = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  // No existing MemoryBank picked: this would make a brand-new one.
  const makesNew = role === "user" && !form.storyId;

  async function submit(e: React.FormEvent, confirmed = false) {
    e.preventDefault();
    setError(null);
    if (makesNew && !confirmed) {
      setConfirmNew(true);
      return;
    }
    setConfirmNew(false);
    setSaving(true);
    try {
      // "User" sends no role, so adding an existing admin to a Story keeps them an admin.
      const r = await postJson("/api/admin/assign", {
        ...form,
        // With no Story picked, a user gets a new folder; an admin goes in the
        // Admin Folder. A viewer has no folder at all.
        storyId: role === "viewer" ? "" : form.storyId || (role === "admin" ? "" : "new"),
        ...(role === "user" ? {} : { role }),
        ...(makesNew ? { confirmNew: true } : {}),
      });
      const name = `${form.firstName} ${form.lastName}`.trim();
      const email = form.email.trim().toLowerCase();
      let inviteError: string | null = null;
      try {
        await postJson("/api/admin/invite", { email });
      } catch (err) {
        inviteError = messageOf(err);
      }
      const summary = [
        role === "admin" ? `${name} is now an admin.` : "",
        role === "viewer" ? `${name} is now a viewer.` : "",
        r.storyName ? `${name} was added to ${r.storyName}.` : "",
        r.sheetWarning ?? "",
        r.docsNote ?? "",
      ];
      setAdded({
        email,
        role,
        summary: summary.filter(Boolean).join(" "),
        inviteError,
      });
      setCopied(false);
      setForm({ firstName: "", lastName: "", email: "", storyId: form.storyId });
      router.refresh();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSaving(false);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Copying was refused: leave the link selected so it can be copied by hand.
      link.current?.select();
    }
  }

  // The pop-up only ever opens in the browser, so the address is known.
  const signInUrl = typeof window === "undefined" ? "" : `${window.location.origin}/login`;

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
        {added ? ROLES[added.role].heading : "Add New User"}
      </h2>
      {added ? (
        <div className="space-y-4 px-3 py-4 sm:p-5">
          <p role="status" className="text-center leading-relaxed [overflow-wrap:anywhere]">
            {added.summary}
          </p>
          {added.inviteError ? (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-danger">
                The invite email did not send: {added.inviteError}
              </p>
              <InviteButton email={added.email} className={`${primaryButton} bg-cream!`} />
            </div>
          ) : (
            <p className="text-center leading-relaxed [overflow-wrap:anywhere]">
              The invite email was sent to <strong>{added.email}</strong>.
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              autoFocus
              onClick={() => setAdded(null)}
              className={primaryButton}
            >
              Add Another
            </button>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className={`${primaryButton} bg-cream!`}
            >
              Close
            </button>
          </div>
        </div>
      ) : confirmNew ? (
        <div className="space-y-4 px-3 py-4 sm:p-5">
          <p role="alert" className="text-center leading-relaxed [overflow-wrap:anywhere]">
            Are you sure you want to create a <strong>new MemoryBank</strong> for{" "}
            <strong>{`${form.firstName} ${form.lastName}`.trim() || "this person"}</strong>?
          </p>
          <p className="text-center text-sm leading-relaxed">
            They are not being added to an existing MemoryBank. To add them to one, go back and
            choose it from the Story list.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={(e) => submit(e as unknown as React.FormEvent, true)}
              className={primaryButton}
            >
              {saving ? "Creating…" : "Yes, Create It"}
            </button>
            <button
              type="button"
              autoFocus
              disabled={saving}
              onClick={() => setConfirmNew(false)}
              className={`${primaryButton} bg-cream!`}
            >
              Go Back
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4 px-3 py-4 sm:p-5">
          <fieldset>
            <legend className="label mb-1">Add as</legend>
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              {(Object.keys(ROLES) as Role[]).map((option) => (
                <label key={option} className={choice(role === option)}>
                  <input
                    type="radio"
                    name="role"
                    className="sr-only"
                    checked={role === option}
                    onChange={() => setRole(option)}
                  />
                  {ROLES[option].label}
                </label>
              ))}
            </div>
            {ROLES[role].about && (
              <p className="mt-2 text-sm leading-relaxed">{ROLES[role].about}</p>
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
          {role !== "viewer" && (
          <label className="label block">
            Story
            <select
              className={`${field} mt-1 font-normal not-italic`}
              value={form.storyId}
              onChange={(e) => setForm({ ...form, storyId: e.target.value })}
            >
              <option value="">
                {role === "admin" ? "Admin Folder" : "A new MemoryBank for them"}
              </option>
              {stories.filter((s) => !s.adminProject).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          )}
          {error && (
            <p
              role="alert"
              className="border-2 border-danger px-3 py-2 text-sm text-danger [overflow-wrap:anywhere]"
            >
              {error}
            </p>
          )}
          <button type="submit" disabled={saving} className={primaryButton}>
            {saving ? "Adding and inviting…" : "Add and Invite New User"}
          </button>
          <div className="border-t-2 border-orange/40 pt-4">
            <label htmlFor="sign-in-link" className="label mb-1 block">
              Invite link
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="sign-in-link"
                ref={link}
                readOnly
                value={signInUrl}
                onFocus={(e) => e.target.select()}
                className={`${field} min-w-0 sm:flex-1`}
              />
              <button
                type="button"
                onClick={() => copy(signInUrl)}
                className={`${primaryButton} bg-cream! sm:w-auto! sm:shrink-0`}
              >
                {copied ? "Link Copied ✓" : "Copy Invite Link"}
              </button>
            </div>
            <p className="mt-2 text-sm leading-relaxed">
              To send by text or message. It opens the sign-in page, and works for them once
              they&rsquo;ve been added.
            </p>
          </div>
        </form>
      )}
      {!added && (
        <div className="pb-3 text-center">
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className={`label min-h-11 px-3 text-sm hover:underline ${focusRing}`}
          >
            Close
          </button>
        </div>
      )}
    </dialog>
  );
}
