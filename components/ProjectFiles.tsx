"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useRef, useState, useTransition } from "react";
import { DropboxLogo, GoogleDriveLogo } from "@/components/BrandLogos";
import Pagination from "@/components/Pagination";
import Previewer, { previewOf } from "@/components/Previewer";
import UploadList from "@/components/UploadList";
import { field, focusRing, messageOf, postJson, smallButton } from "@/components/ui";
import ZipControls, { toggled, ZipCheckbox } from "@/components/ZipControls";
import type { FolderEntry, SharedFolder } from "@/lib/drive";
import { canDownload, formatBytes } from "@/lib/format";
import {
  dropboxConfigured,
  googleConfigured,
  pickFromDropbox,
  pickFromGoogleDrive,
} from "@/lib/pickers";
import { useUploader } from "@/lib/useUploader";

const PAGE_SIZE = 50;

const extensionOf = (name: string) =>
  name.includes(".") ? name.split(".").pop()!.slice(0, 4) : "file";

const dateOf = (iso: string) =>
  iso
    ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "";

/** "New Folder 1", "New Folder 2"... whichever is the first not already here. */
function nextFolderName(entries: FolderEntry[]) {
  const taken = new Set(entries.filter((e) => e.isFolder).map((e) => e.name.toLowerCase()));
  let n = 1;
  while (taken.has(`new folder ${n}`)) n++;
  return `New Folder ${n}`;
}

/** One folder of the admins' shared workspace: its folders and files, and uploading into it. */
export default function ProjectFiles({
  folderId,
  trail,
  entries,
}: {
  folderId: string;
  trail: SharedFolder["trail"];
  entries: FolderEntry[];
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [refreshing, startRefresh] = useTransition();
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState<"google" | "dropbox" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newName, setNewName] = useState<string | null>(null); // null: not naming a folder
  const [creating, setCreating] = useState(false);
  const [page, setPage] = useState(1);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // Deleted here, and hidden at once: Drive can take a few seconds to drop them.
  const [deleted, setDeleted] = useState<Set<string>>(new Set());

  const onJobDone = useCallback(() => router.refresh(), [router]);
  const { jobs, addFiles, addDriveFiles, addDropboxFiles, cancel, retry } = useUploader(
    onJobDone,
    folderId,
  );

  const listed = entries.filter((e) => !deleted.has(e.id));
  const totalPages = Math.max(1, Math.ceil(listed.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);

  async function connect(kind: "google" | "dropbox") {
    setNotice(null);
    setBusy(kind);
    try {
      if (kind === "google") addDriveFiles(await pickFromGoogleDrive());
      else addDropboxFiles(await pickFromDropbox());
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg !== "cancelled") {
        setNotice(
          `Could not connect to ${kind === "google" ? "Google Drive" : "Dropbox"}. ${msg}`.trim(),
        );
      }
    } finally {
      setBusy(null);
    }
  }

  async function remove(entry: FolderEntry) {
    setNotice(null);
    setDeletingId(entry.id);
    try {
      const res = await fetch(`/api/admin/folders/${folderId}/files/${entry.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Could not delete that file");
      }
      setDeleted((ids) => new Set(ids).add(entry.id));
      startRefresh(() => router.refresh());
    } catch (err) {
      setNotice(`${entry.name}: ${messageOf(err)}`);
    } finally {
      setDeletingId(null);
      setConfirmingId(null);
    }
  }

  async function createFolder(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setCreating(true);
    try {
      await postJson(`/api/admin/folders/${folderId}/folders`, { name: newName });
      setNewName(null);
      startRefresh(() => router.refresh());
    } catch (err) {
      setNotice(messageOf(err));
    } finally {
      setCreating(false);
    }
  }

  const previews = listed.flatMap(
    (e) => (!e.isFolder && previewOf(e, `/api/admin/folders/${folderId}/files/${e.id}`)) || [],
  );
  const importButton = `${smallButton} flex w-12 items-center justify-center`;

  return (
    // The whole box takes dropped files.
    <section
      aria-label="Project files"
      className={`panel p-3 sm:p-5 ${dragging ? "bg-tint!" : ""}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length) addFiles(files);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) addFiles(files);
          e.target.value = ""; // allow re-selecting the same file
        }}
      />

      <nav aria-label="Folder path" className="flex flex-wrap items-center gap-x-2 text-lg">
        {trail.map((f, i) =>
          i < trail.length - 1 ? (
            <Fragment key={f.id}>
              <Link
                href={`/admin/folders/${f.id}`}
                className={`text-orange-ink underline underline-offset-4 [overflow-wrap:anywhere] ${focusRing}`}
              >
                {f.name}
              </Link>
              <span aria-hidden className="text-ink/50">
                /
              </span>
            </Fragment>
          ) : (
            <h2 key={f.id} aria-current="page" className="font-bold [overflow-wrap:anywhere]">
              {f.name}
            </h2>
          ),
        )}
      </nav>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className={`${smallButton} border-brown! bg-orange-deep px-5 text-ink!`}
        >
          Upload files
        </button>
        <button
          type="button"
          onClick={() => setNewName((n) => n ?? nextFolderName(entries))}
          className={smallButton}
        >
          New folder
        </button>
        <span className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={() => connect("google")}
            disabled={!googleConfigured || busy === "google"}
            className={importButton}
          >
            <GoogleDriveLogo className="h-5" />
          </button>
          <button
            type="button"
            onClick={() => connect("dropbox")}
            disabled={!dropboxConfigured || busy === "dropbox"}
            className={importButton}
          >
            <DropboxLogo className="h-5" />
          </button>
        </span>
      </div>

      {newName !== null && (
        <form onSubmit={createFolder} className="mt-3 flex flex-wrap gap-2">
          <input
            autoFocus
            // Selected on arrival, so typing replaces the suggested name.
            onFocus={(e) => e.target.select()}
            aria-label="Folder name"
            placeholder="Folder name"
            maxLength={100}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className={`${field} min-w-0 flex-1`}
          />
          <button
            type="submit"
            disabled={creating || refreshing || !newName.trim()}
            className={smallButton}
          >
            {creating ? "Creating…" : "Create"}
          </button>
          <button type="button" onClick={() => setNewName(null)} className={smallButton}>
            Cancel
          </button>
        </form>
      )}

      {notice && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {notice}
        </p>
      )}

      {jobs.length > 0 && (
        <div className="mt-4 [&>section]:mb-0">
          <UploadList jobs={jobs} onCancel={cancel} onRetry={retry} />
        </div>
      )}

      {listed.length > 0 && (
        <div className="mt-4">
          <ZipControls
            zip={{ from: "folders", folderId }}
            files={listed.filter((e) => !e.isFolder && canDownload(e.mimeType))}
            selected={selected}
            onSelected={setSelected}
          />
        </div>
      )}

      {listed.length === 0 ? (
        <p className="mt-4 border-2 border-dashed border-orange/60 px-4 py-8 text-center text-ink/70">
          No project files here yet. Drop files in this box, or use Upload files.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-orange/40 border-t border-orange/40">
          {listed.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((entry) => {
            const url = `/api/admin/folders/${folderId}/files/${entry.id}`;
            const openable = !entry.isFolder && canDownload(entry.mimeType);
            const name = `block truncate py-2 ${focusRing}`;
            return (
              <li
                key={entry.id}
                className={`flex min-h-12 items-center gap-2 sm:gap-3 ${
                  confirmingId === entry.id ? "flex-wrap" : ""
                }`}
              >
                <span className="flex w-5 shrink-0 justify-center">
                  {openable && (
                    <ZipCheckbox
                      name={entry.name}
                      checked={selected.has(entry.id)}
                      onChange={() => setSelected(toggled(selected, entry.id))}
                    />
                  )}
                </span>
                {entry.isFolder ? (
                  <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-9 shrink-0 text-orange" fill="currentColor">
                    <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4H9l2.2 2.5h7.3A2.5 2.5 0 0 1 21 9v8.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
                  </svg>
                ) : (
                  <span aria-hidden className="w-9 shrink-0 text-center text-[0.65rem] font-bold uppercase text-orange-ink">
                    {extensionOf(entry.name)}
                  </span>
                )}
                <span className="min-w-0 flex-1" title={entry.name}>
                  {entry.isFolder ? (
                    <Link href={`/admin/folders/${entry.id}`} className={`${name} font-bold hover:underline`}>
                      {entry.name}
                    </Link>
                  ) : previews.some((p) => p.id === entry.id) ? (
                    <button
                      type="button"
                      onClick={() => setPreviewing(entry.id)}
                      className={`${name} w-full cursor-zoom-in text-left hover:underline`}
                    >
                      {entry.name}
                    </button>
                  ) : openable ? (
                    <a href={url} target="_blank" rel="noopener" className={`${name} hover:underline`}>
                      {entry.name}
                    </a>
                  ) : (
                    <span className={name}>{entry.name}</span>
                  )}
                </span>
                <span className="hidden w-20 shrink-0 text-right text-sm text-ink/70 sm:block">
                  {entry.isFolder ? "" : formatBytes(entry.size)}
                </span>
                {/* The date is the viewer's own, which the server can't know. */}
                <span suppressHydrationWarning className="hidden w-28 shrink-0 text-right text-sm text-ink/70 sm:block">
                  {dateOf(entry.modified)}
                </span>
                {confirmingId === entry.id ? (
                  <span className="flex w-full items-center justify-end gap-2 pb-2 sm:w-auto sm:pb-0">
                    <span className="text-xs font-bold text-danger">Move to Drive trash?</span>
                    <button
                      type="button"
                      onClick={() => remove(entry)}
                      disabled={deletingId !== null}
                      className={`${smallButton} border-danger! text-danger!`}
                    >
                      {deletingId === entry.id ? "Deleting…" : "Delete"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingId(null)}
                      disabled={deletingId === entry.id}
                      className={smallButton}
                    >
                      Keep
                    </button>
                  </span>
                ) : (
                  <>
                    <span className="shrink-0 text-right text-sm sm:w-20">
                      {openable && (
                        <a
                          href={`${url}?download=1`}
                          aria-label={`Download ${entry.name}`}
                          title="Download"
                          className={`flex h-10 min-w-10 items-center justify-center font-bold text-orange-ink hover:underline ${focusRing}`}
                        >
                          {/* An arrow on a phone, so the file name has room. */}
                          <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 sm:hidden" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />
                          </svg>
                          <span className="hidden sm:inline">Download</span>
                        </a>
                      )}
                    </span>
                    <span className="flex w-10 shrink-0 justify-center">
                      {!entry.isFolder && (
                        <button
                          type="button"
                          onClick={() => setConfirmingId(entry.id)}
                          disabled={deletingId !== null}
                          aria-label={`Delete ${entry.name}`}
                          title="Delete"
                          className={`flex h-10 w-10 items-center justify-center text-orange-ink enabled:hover:bg-tint enabled:hover:text-danger ${focusRing}`}
                        >
                          <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                          </svg>
                        </button>
                      )}
                    </span>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Previewer items={previews} openId={previewing} onChange={setPreviewing} />
      <Pagination current={current} total={totalPages} label="File pages" onChange={setPage} />
    </section>
  );
}
