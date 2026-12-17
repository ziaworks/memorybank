"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import InviteButton from "@/components/InviteButton";
import RemoveUserDialog from "@/components/RemoveUserDialog";
import { focusRing, smallButton } from "@/components/ui";

export type UserEntry = {
  email: string;
  name: string;
  role: "Admin" | "User" | "Viewer";
  /** The Story they are in, or "" if they are not in one yet. */
  story: string;
  storyId: string;
  folderId: string | null;
  /** Why they can't be removed, if they can't. */
  fixed: "You" | "Built in" | null;
};

type Folder = { id: string; name: string; adminProject: boolean };

export default function UserList({ users, folders }: { users: UserEntry[]; folders: Folder[] }) {
  const router = useRouter();
  // The Story folder being shown, or "" for everyone.
  const [storyId, setStoryId] = useState("");
  const [removing, setRemoving] = useState<UserEntry | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const shown = storyId ? users.filter((u) => u.storyId === storyId) : users;
  const adminFolder = folders.find((f) => f.adminProject);
  const storyFolders = folders.filter((f) => !f.adminProject);

  return (
    <section className="panel" aria-label="Users">
      <div className="panel-head relative p-0! font-medium">
        <select
          aria-label="Show users in"
          value={storyId}
          onChange={(e) => setStoryId(e.target.value)}
          className={`min-h-12 w-full cursor-pointer appearance-none truncate bg-transparent px-10 text-center [text-align-last:center] ${focusRing}`}
        >
          <option value="">All Users</option>
          {adminFolder && <option value={adminFolder.id}>{adminFolder.name}</option>}
          {storyFolders.length > 0 && (
            <optgroup label="Story Folders">
              {storyFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <svg
          aria-hidden="true"
          viewBox="0 0 12 8"
          className="pointer-events-none absolute top-1/2 right-4 w-3.5 -translate-y-1/2"
        >
          <path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </div>
      {warning && (
        <p role="alert" className="px-4 pt-3 text-sm text-danger">
          {warning}
        </p>
      )}
      {shown.length === 0 && (
        <p className="p-6 text-center text-ink/70">No one is in this folder yet.</p>
      )}
      <ul className="divide-y-2 divide-orange/40">
        {shown.map((u) => (
          <li key={u.email} className="flex min-h-16 items-center gap-3 px-3 py-3 sm:px-4">
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <span className="block font-bold">
                {u.folderId ? (
                  <Link
                    href={`/admin/people/${u.folderId}`}
                    className={`underline-offset-4 hover:underline ${focusRing}`}
                  >
                    {u.name || u.email}
                  </Link>
                ) : (
                  u.name || u.email
                )}
              </span>
              {u.name && <span className="block text-sm text-ink/70">{u.email}</span>}
              <span className="block text-sm text-ink/70">
                {u.story || (u.role === "Viewer" ? "View only" : "Not in a Story yet")}
              </span>
              {/* An admin's name opens a page that also manages them, so say where it leads. */}
              {u.role === "Admin" && u.folderId && (
                <Link
                  href={`/admin/people/${u.folderId}`}
                  className={`label flex min-h-8 items-center text-sm underline underline-offset-4 ${focusRing}`}
                >
                  Open MemoryBank
                </Link>
              )}
              <span data-edit className="block">
                <InviteButton
                  email={u.email}
                  className={`label block min-h-8 text-sm underline underline-offset-4 disabled:no-underline ${focusRing}`}
                />
              </span>
            </span>
            {/* Role over the button on a phone, side by side on wider screens. */}
            <span className="flex w-20 shrink-0 flex-col items-center gap-1 sm:w-auto sm:flex-row sm:gap-3">
              <span className="label sm:w-16 sm:text-center">
                <span className="sr-only">Role: </span>
                {u.role}
              </span>
              {u.fixed ? (
                <span className="w-20 text-center text-sm text-ink/60">{u.fixed}</span>
              ) : (
                <button
                  type="button"
                  data-edit
                  onClick={() => setRemoving(u)}
                  aria-label={`Remove ${u.name || u.email}`}
                  className={`${smallButton} w-20 px-1!`}
                >
                  Remove
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {removing && (
        <RemoveUserDialog
          email={removing.email}
          name={removing.name || removing.email}
          onCancel={() => setRemoving(null)}
          onRemoved={(sheetWarning) => {
            setWarning(sheetWarning ?? null);
            setRemoving(null);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
