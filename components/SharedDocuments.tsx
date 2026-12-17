"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, useTransition } from "react";
import { DropboxLogo, GoogleDriveLogo } from "@/components/BrandLogos";
import UploadList from "@/components/UploadList";
import { field, focusRing, messageOf, postJson, smallButton } from "@/components/ui";
import type { SharedDoc } from "@/lib/docs";
import { canDownload } from "@/lib/format";
import { dropboxConfigured, googleConfigured } from "@/lib/pickers";
import { usePickers } from "@/lib/usePickers";
import { useUploader } from "@/lib/useUploader";

const NEW = [
  { type: "document", button: "New Document", name: "Untitled Document" },
  { type: "spreadsheet", button: "New Spreadsheet", name: "Untitled Spreadsheet" },
  { type: "presentation", button: "New Presentation", name: "Untitled Presentation" },
] as const;

const KINDS: Record<string, string> = {
  "application/vnd.google-apps.document": "Doc",
  "application/vnd.google-apps.spreadsheet": "Sheet",
  "application/vnd.google-apps.presentation": "Slides",
  "application/vnd.google-apps.folder": "Folder",
};

const kindOf = (doc: SharedDoc) =>
  KINDS[doc.mimeType] ?? (doc.name.includes(".") ? doc.name.split(".").pop()!.slice(0, 4) : "File");

const dateOf = (iso: string) =>
  iso
    ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "";

/** The documents: open one in Google in a new tab, start a new one, or add a file. */
export default function SharedDocuments({
  folderId,
  docs,
  email,
  lockedId = null,
  readOnly = false,
}: {
  folderId: string;
  docs: SharedDoc[];
  /** The signed-in admin's, which Google has to know them by too. */
  email: string;
  /** The one file that can't be deleted: the user database. */
  lockedId?: string | null;
  /** A viewer is looking: documents open as a copy to read, and the buttons say they can't be used. */
  readOnly?: boolean;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [refreshing, startRefresh] = useTransition();
  const [making, setMaking] = useState<{ type: string; name: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // Deleted here, and hidden at once: Drive can take a few seconds to drop them.
  const [deleted, setDeleted] = useState<Set<string>>(new Set());

  const onJobDone = useCallback(() => router.refresh(), [router]);
  const { jobs, addFiles, addDriveFiles, addDropboxFiles, cancel, retry } = useUploader(
    onJobDone,
    folderId,
  );
  const { busy, connect } = usePickers({ addDriveFiles, addDropboxFiles, setNotice });
  const listed = docs.filter((d) => !deleted.has(d.id));

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!making) return;
    setNotice(null);
    setCreating(true);
    // Opened now, during the click, so the browser doesn't block it.
    const tab = window.open("", "_blank");
    try {
      const { url } = await postJson("/api/admin/documents", making);
      if (tab && url) {
        tab.opener = null;
        tab.location.href = url;
      }
      setMaking(null);
      startRefresh(() => router.refresh());
    } catch (err) {
      tab?.close();
      setNotice(messageOf(err));
    } finally {
      setCreating(false);
    }
  }

  async function remove(doc: SharedDoc) {
    setNotice(null);
    setDeletingId(doc.id);
    try {
      const res = await fetch(`/api/admin/folders/${folderId}/files/${doc.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Could not delete that file");
      }
      setDeleted((ids) => new Set(ids).add(doc.id));
      startRefresh(() => router.refresh());
    } catch (err) {
      setNotice(`${doc.name}: ${messageOf(err)}`);
    } finally {
      setDeletingId(null);
      setConfirmingId(null);
    }
  }

  return (
    <section aria-label="Shared documents" className="panel p-3 sm:p-5">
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
      <p className="text-sm leading-relaxed [overflow-wrap:anywhere]">
        {readOnly
          ? "Google documents open as a PDF to read. Other files may download."
          : `Each one opens in Google in a new tab. Sign in there with ${email}. Changes save as you type, so just close the tab when you are done.`}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {NEW.map((n) => (
          <button
            key={n.type}
            type="button"
            data-edit
            onClick={() => setMaking({ type: n.type, name: n.name })}
            className={smallButton}
          >
            {n.button}
          </button>
        ))}
        <button type="button" data-edit onClick={() => inputRef.current?.click()} className={smallButton}>
          Upload files
        </button>
        <span className="ml-auto flex gap-2">
          <button
            type="button"
            data-edit
            onClick={() => connect("google")}
            disabled={!googleConfigured || busy === "google"}
            aria-label="Add from Google Drive"
            className={`${smallButton} flex w-12 items-center justify-center`}
          >
            <GoogleDriveLogo className="h-5" />
          </button>
          <button
            type="button"
            data-edit
            onClick={() => connect("dropbox")}
            disabled={!dropboxConfigured || busy === "dropbox"}
            aria-label="Add from Dropbox"
            className={`${smallButton} flex w-12 items-center justify-center`}
          >
            <DropboxLogo className="h-5" />
          </button>
        </span>
      </div>


      {making && (
        <form onSubmit={create} className="mt-3 flex flex-wrap gap-2">
          <input
            key={making.type}
            autoFocus
            // Selected on arrival, so typing replaces the suggested name.
            onFocus={(e) => e.target.select()}
            aria-label="Document name"
            maxLength={150}
            value={making.name}
            onChange={(e) => setMaking({ ...making, name: e.target.value })}
            className={`${field} min-w-0 flex-1`}
          />
          <button
            type="submit"
            disabled={creating || refreshing || !making.name.trim()}
            className={smallButton}
          >
            {creating ? "Creating…" : "Create"}
          </button>
          <button type="button" onClick={() => setMaking(null)} className={smallButton}>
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

      {listed.length === 0 ? (
        <p className="mt-4 border-2 border-dashed border-orange/60 px-4 py-8 text-center text-ink/70">
          {readOnly
            ? "No shared documents yet."
            : "No shared documents yet. Start a new one, or upload a Word or Excel file."}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-orange/40 border-t border-orange/40">
          {listed.map((doc) => {
            // A viewer gets the file through MemoryBank, which only reads it.
            const href = !readOnly
              ? doc.url
              : canDownload(doc.mimeType)
                ? `/api/admin/folders/${folderId}/files/${doc.id}`
                : null;
            return (
            <li
              key={doc.id}
              className={`flex min-h-12 items-center gap-2 sm:gap-3 ${
                confirmingId === doc.id ? "flex-wrap" : ""
              }`}
            >
              <span aria-hidden className="w-12 shrink-0 text-center text-[0.65rem] font-bold uppercase text-orange-ink">
                {kindOf(doc)}
              </span>
              <span className="min-w-0 flex-1">
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener"
                    title={doc.name}
                    className={`block truncate py-2 font-bold hover:underline ${focusRing}`}
                  >
                    {doc.name}
                  </a>
                ) : (
                  <span title={doc.name} className="block truncate py-2 font-bold">
                    {doc.name}
                  </span>
                )}
              </span>
              {/* The date is the viewer's own, which the server can't know. */}
              <span suppressHydrationWarning className="hidden w-28 shrink-0 text-right text-sm text-ink/70 sm:block">
                {dateOf(doc.modified)}
              </span>
              {confirmingId === doc.id ? (
                <span className="flex w-full items-center justify-end gap-2 pb-2 sm:w-auto sm:pb-0">
                  <span className="text-xs font-bold text-danger">Move to Drive trash?</span>
                  <button
                    type="button"
                    onClick={() => remove(doc)}
                    disabled={deletingId !== null}
                    className={`${smallButton} border-danger! text-danger!`}
                  >
                    {deletingId === doc.id ? "Deleting…" : "Delete"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingId(null)}
                    disabled={deletingId === doc.id}
                    className={smallButton}
                  >
                    Keep
                  </button>
                </span>
              ) : (
                <>
                  {href && (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener"
                      aria-label={`Open ${doc.name}`}
                      className={`flex h-10 shrink-0 items-center font-bold text-orange-ink hover:underline ${focusRing}`}
                    >
                      Open
                    </a>
                  )}
                  <span className="flex w-10 shrink-0 justify-center">
                    {doc.mimeType !== "application/vnd.google-apps.folder" && doc.id !== lockedId && (
                      <button
                        type="button"
                        data-edit
                        onClick={() => setConfirmingId(doc.id)}
                        disabled={deletingId !== null}
                        aria-label={`Delete ${doc.name}`}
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
    </section>
  );
}
