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

/**
 * Switch someone's root folder, take away their admin access, or remove them.
 * Nobody is made an admin here: admins are added as new users.
 */
export default function PersonActions({
  person,
  folderId,
  stories,
  otherStories,
  nextFolderName,
  isAdmin,
  isSelf,
  isBuiltIn,
  inAdminFolder,
  friendsVisible,
  readOnly = false,
}: {
  person: Person;
  /** The person's own folder. */
  folderId: string;
  /** The root folders that belong to this person. */
  stories: StoryOption[];
  /** Every other MemoryBank they could be moved into. */
  otherStories: StoryOption[];
  /** What "Add New" calls the folder unless a different name is typed. */
  nextFolderName: string;
  isAdmin: boolean;
  isSelf: boolean;
  isBuiltIn: boolean;
  /** Their MemoryBank is in the Admin Folder, so there is no root folder to switch. */
  inAdminFolder: boolean;
  /** Whether they can see their own Friends and Family list. */
  friendsVisible: boolean;
  /** A viewer is looking: the controls are shown, and say they can't be used. */
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [removing, setRemoving] = useState(false);
  const [newName, setNewName] = useState<string | null>(null); // null: not adding a folder
  const [target, setTarget] = useState<string | null>(null); // a folder chosen, not yet moved to
  const [sure, setSure] = useState(false); // asking whether a new MemoryBank should really be made
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const busy = saving || refreshing;
  // A dropdown opens before a click can be stopped, so for a viewer the click
  // lands on what is around it instead.
  const guard = (select: React.ReactNode) =>
    readOnly ? (
      <div data-edit role="button" tabIndex={0} className="cursor-pointer [&>select]:pointer-events-none">
        {select}
      </div>
    ) : (
      select
    );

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
    }
  }

  const move = (storyId: string) =>
    run(async () => {
      const r = await postJson("/api/admin/assign", { ...person, storyId });
      setTarget(null);
      return `Moved to ${r.storyName}.${r.sheetWarning ? ` ${r.sheetWarning}` : ""}`;
    });
  const targetName = [...stories, ...otherStories].find((s) => s.id === target)?.name;

  const addFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sure) {
      setSure(true);
      return;
    }
    run(async () => {
      setSure(false);
      const r = await postJson("/api/admin/new-folder", { folderId, name: newName });
      setNewName(null);
      return `Created ${r.storyName}. Choose it above to move them there.`;
    });
  };

  const removeAdmin = () =>
    run(async () => {
      const r = await postJson("/api/admin/role", { email: person.email });
      return `They are no longer an admin.${r.docsNote ? ` ${r.docsNote}` : ""}`;
    });

  const setFriendsVisible = (visible: boolean) =>
    run(async () => {
      await postJson("/api/admin/friends-visibility", { folderId, visible });
      return `Their Friends and Family list is now ${visible ? "visible" : "invisible"} to them.`;
    });

  return (
    <div className="space-y-4">
      {!inAdminFolder && (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <label htmlFor="root-folder" className="label">
              Change Root Folder
            </label>
            <button
              type="button"
              data-edit
              onClick={() => setNewName(nextFolderName)}
              disabled={busy || newName !== null}
              className={`label min-h-10 underline underline-offset-4 disabled:opacity-45 ${focusRing}`}
            >
              Add New
            </button>
          </div>
          {guard(
            <select
              id="root-folder"
              className={field}
              value={target ?? person.storyId}
              disabled={busy}
              tabIndex={readOnly ? -1 : undefined}
              onChange={(e) => setTarget(e.target.value === person.storyId ? null : e.target.value)}
            >
              <optgroup label={otherStories.length ? "Their Folders" : "Folders"}>
                {stories.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
              {otherStories.length > 0 && (
                <optgroup label="Other MemoryBanks">
                  {otherStories.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>,
          )}
          {target && targetName && (
            <div className="mt-3">
              <p className="text-sm">
                Move {person.firstName || "them"} to {targetName}? Their files and release go with
                them.
              </p>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  data-edit
                  onClick={() => move(target)}
                  disabled={busy}
                  className={smallButton}
                >
                  Move
                </button>
                <button
                  type="button"
                  onClick={() => setTarget(null)}
                  disabled={busy}
                  className={smallButton}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          {newName !== null && (
            <form onSubmit={addFolder} className="mt-3">
              <label htmlFor="new-folder-name" className="label mb-1 block">
                New Folder Name
              </label>
              {/* Selected on arrival, so typing replaces the suggested name. */}
              <input
                id="new-folder-name"
                autoFocus
                onFocus={(e) => e.target.select()}
                maxLength={100}
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setSure(false);
                }}
                className={field}
              />
              {sure && (
                <p role="alert" className="mt-2 text-sm">
                  Are you sure you want to create a new MemoryBank folder called{" "}
                  <strong>{newName.trim()}</strong>?
                </p>
              )}
              <div className="mt-2 grid grid-cols-2 gap-3">
                <button type="submit" disabled={busy || !newName.trim()} className={smallButton}>
                  {sure ? "Yes, Create It" : "Create"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewName(null);
                    setSure(false);
                  }}
                  disabled={busy}
                  className={smallButton}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {!isAdmin && (
        <div>
          <label htmlFor="friends-list" className="label mb-1 block">
            Friends and Family list
          </label>
          {guard(
            <select
              id="friends-list"
              className={field}
              value={friendsVisible ? "visible" : "invisible"}
              disabled={busy}
              tabIndex={readOnly ? -1 : undefined}
              onChange={(e) => setFriendsVisible(e.target.value === "visible")}
            >
              <option value="visible">Visible to {person.firstName || "them"}</option>
              <option value="invisible">Invisible to {person.firstName || "them"}</option>
            </select>,
          )}
        </div>
      )}

      <div data-edit>
        <InviteButton key={person.email} email={person.email} className={`${smallButton} w-full`} />
      </div>

      {!isSelf && (
        <div className={`grid gap-3 ${isAdmin ? "grid-cols-2" : ""}`}>
          {isAdmin && (
            <button
              type="button"
              data-edit
              onClick={removeAdmin}
              // A disabled button gets no click, and a viewer's click needs answering.
              disabled={busy || (isBuiltIn && !readOnly)}
              title={isBuiltIn ? "This admin is built in" : undefined}
              className={smallButton}
            >
              Remove admin
            </button>
          )}
          <button
            type="button"
            data-edit
            onClick={() => setRemoving(true)}
            disabled={busy || (isBuiltIn && !readOnly)}
            title={isBuiltIn ? "This admin is built in" : undefined}
            className={smallButton}
          >
            Remove user
          </button>
        </div>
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
