"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { StoryOption } from "@/components/AddUserDialog";
import InviteButton from "@/components/InviteButton";
import RemoveUserDialog from "@/components/RemoveUserDialog";
import { field, focusRing, messageOf, postJson, smallButton } from "@/components/ui";

type Person = {
  email: string;
  firstName: string;
  lastName: string;
  storyId: string;
};

/** Switch someone's root folder, change their admin access, or remove them. */
export default function PersonActions({
  person,
  folderId,
  stories,
  isAdmin,
  isSelf,
  isBuiltIn,
  friendsVisible,
}: {
  person: Person;
  /** The person's own folder. */
  folderId: string;
  /** Only the root folders that belong to this person. */
  stories: StoryOption[];
  isAdmin: boolean;
  isSelf: boolean;
  isBuiltIn: boolean;
  /** Whether they can see their own Friends and Family list. */
  friendsVisible: boolean;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const busy = saving || refreshing;

  async function run(action: () => Promise<string>) {
    setMsg(null);
    setSaving(true);
    try {
      setMsg({ ok: true, text: await action() });
      startRefresh(() => router.refresh());
    } catch (err) {
      setMsg({ ok: false, text: messageOf(err) });
    } finally {
      setSaving(false);
      setConfirming(false);
    }
  }

  const move = (storyId: string) =>
    run(async () => {
      const r = await postJson("/api/admin/assign", { ...person, storyId });
      return `Moved to ${r.storyName}.${r.sheetWarning ? ` ${r.sheetWarning}` : ""}`;
    });

  const addFolder = () =>
    run(async () => {
      const r = await postJson("/api/admin/new-folder", { folderId });
      return `Created ${r.storyName}. Choose it above to move them there.`;
    });

  const setRole = (role: "admin" | "user") =>
    run(async () => {
      await postJson("/api/admin/role", { email: person.email, role });
      return role === "admin" ? "They are now an admin." : "They are no longer an admin.";
    });

  const setFriendsVisible = (visible: boolean) =>
    run(async () => {
      await postJson("/api/admin/friends-visibility", { folderId, visible });
      return `Their Friends and Family list is now ${visible ? "visible" : "invisible"} to them.`;
    });

  const confirm = (question: string, yes: string, onYes: () => void) => (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <p className="w-full text-center text-sm font-bold text-danger">{question}</p>
      <button
        type="button"
        onClick={onYes}
        disabled={busy}
        className={`${smallButton} border-danger! text-danger!`}
      >
        {yes}
      </button>
      <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={smallButton}>
        Cancel
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <label htmlFor="root-folder" className="label">
            Change Root Folder
          </label>
          <button
            type="button"
            onClick={addFolder}
            disabled={busy}
            className={`label min-h-10 underline underline-offset-4 disabled:opacity-45 ${focusRing}`}
          >
            Add New
          </button>
        </div>
        <select
          id="root-folder"
          className={field}
          value={person.storyId}
          disabled={busy}
          onChange={(e) => move(e.target.value)}
        >
          {stories.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {!isAdmin && (
        <div>
          <label htmlFor="friends-list" className="label mb-1 block">
            Friends and Family list
          </label>
          <select
            id="friends-list"
            className={field}
            value={friendsVisible ? "visible" : "invisible"}
            disabled={busy}
            onChange={(e) => setFriendsVisible(e.target.value === "visible")}
          >
            <option value="visible">Visible to {person.firstName || "them"}</option>
            <option value="invisible">Invisible to {person.firstName || "them"}</option>
          </select>
        </div>
      )}

      <InviteButton key={person.email} email={person.email} className={`${smallButton} w-full`} />

      {confirming ? (
        confirm(
          "Make them an admin? They will see everyone’s files and can add or remove people.",
          "Make admin",
          () => setRole("admin"),
        )
      ) : (
        !isSelf && (
          <div className="grid grid-cols-2 gap-3">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => setRole("user")}
                disabled={busy || isBuiltIn}
                title={isBuiltIn ? "This admin is built in" : undefined}
                className={smallButton}
              >
                Remove admin
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                disabled={busy}
                className={smallButton}
              >
                Make admin
              </button>
            )}
            <button
              type="button"
              onClick={() => setRemoving(true)}
              disabled={busy || isBuiltIn}
              title={isBuiltIn ? "This admin is built in" : undefined}
              className={smallButton}
            >
              Remove user
            </button>
          </div>
        )
      )}

      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={`border-2 px-3 py-2 text-sm ${msg.ok ? "border-orange" : "border-danger text-danger"}`}
        >
          {msg.text}
        </p>
      )}

      {removing && (
        <RemoveUserDialog
          email={person.email}
          name={`${person.firstName} ${person.lastName}`.trim() || person.email}
          onCancel={() => setRemoving(false)}
          onRemoved={() => {
            router.push("/");
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
