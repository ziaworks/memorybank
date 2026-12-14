"use client";

import { useEffect, useRef, useState } from "react";
import Pagination from "@/components/Pagination";
import Previewer, { previewOf } from "@/components/Previewer";
import { focusRing, smallButton } from "@/components/ui";
import { canDownload, formatBytes } from "@/lib/format";

const PAGE_SIZE = 25;

type FileRow = {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  hasThumbnail: boolean;
};

const previewFor = (f: FileRow) => {
  const url = `/api/drive/files/${f.id}`;
  return previewOf(f, url, `${url}?view=1`, url);
};

/** Picture and name over size. A photo or video opens when either is clicked. */
function Named({ file, onPreview }: { file: FileRow; onPreview: (id: string) => void }) {
  const inside = (
    <>
      <Thumbnail file={file} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium" title={file.name}>
          {file.name}
        </span>
        <span className="block text-xs text-ink/70">{formatBytes(file.size)}</span>
      </span>
    </>
  );
  const row = "flex min-w-0 flex-1 items-center gap-3 text-left";
  return previewFor(file) ? (
    <button
      type="button"
      onClick={() => onPreview(file.id)}
      aria-label={`Preview ${file.name}`}
      className={`${row} cursor-zoom-in hover:opacity-85 ${focusRing}`}
    >
      {inside}
    </button>
  ) : (
    <span className={row}>{inside}</span>
  );
}

function DownloadLink({ file }: { file: FileRow }) {
  if (!canDownload(file.mimeType)) return null;
  return (
    <a
      href={`/api/drive/files/${file.id}`}
      aria-label={`Download ${file.name}`}
      title="Download"
      className={`flex h-10 min-w-10 shrink-0 items-center justify-center font-bold text-orange-ink hover:bg-tint sm:px-2 ${focusRing}`}
    >
      {/* An arrow on a phone, so the file name has room; the word when there is space. */}
      <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 sm:hidden" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />
      </svg>
      <span className="hidden sm:inline">Download</span>
    </a>
  );
}

/** The picture Drive made of the file, or its extension when there is none. */
function Thumbnail({ file }: { file: FileRow }) {
  const [broken, setBroken] = useState(false);
  const box = "h-12 w-12 shrink-0 border border-orange/60 bg-tint";

  if (!file.hasThumbnail || broken) {
    const extension = file.name.includes(".") ? file.name.split(".").pop()!.slice(0, 4) : "file";
    return (
      <span
        aria-hidden
        className={`${box} flex items-center justify-center text-[0.65rem] font-bold uppercase text-orange-ink`}
      >
        {extension}
      </span>
    );
  }
  return (
    // next/image cannot be used: its optimizer would not send the sign-in cookie.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/api/drive/files/${file.id}/thumbnail`}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setBroken(true)}
      className={`${box} object-cover`}
    />
  );
}

export default function RecentFiles({
  refreshKey,
  hasUploads,
}: {
  refreshKey: number;
  hasUploads: boolean;
}) {
  const [files, setFiles] = useState<FileRow[] | null>(null);
  // What admins have added: theirs to see and download, not to delete.
  const [adminFiles, setAdminFiles] = useState<FileRow[]>([]);
  const [adminPage, setAdminPage] = useState(1);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const topRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/drive/list", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { files: FileRow[]; adminUploads: FileRow[] };
        if (!cancelled) {
          setFiles(data.files);
          setAdminFiles(data.adminUploads);
          setFailed(false);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const totalPages = Math.max(1, Math.ceil((files?.length ?? 0) / PAGE_SIZE));
  // Deleting the last file on the last page must not leave an empty page.
  const current = Math.min(page, totalPages);
  const shown = files?.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE) ?? [];

  const adminPages = Math.max(1, Math.ceil(adminFiles.length / PAGE_SIZE));
  const adminCurrent = Math.min(adminPage, adminPages);

  function goTo(next: number) {
    setPage(next);
    setConfirmingId(null);
    setDeleteError(null);
    topRef.current?.scrollIntoView({ block: "start" });
  }

  async function remove(file: FileRow) {
    setDeletingId(file.id);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/drive/files/${file.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Could not delete that file");
      }
      setFiles((list) => list?.filter((f) => f.id !== file.id) ?? null);
    } catch (err) {
      setDeleteError(`${file.name}: ${err instanceof Error ? err.message : "Could not delete"}`);
    } finally {
      setDeletingId(null);
      setConfirmingId(null);
    }
  }

  return (
    <section aria-label="Your saved files" ref={topRef}>
      <h3 className="label mb-2">
        Saved{files ? ` (${files.length} item${files.length === 1 ? "" : "s"})` : ""}:
      </h3>
      {failed && <p className="text-sm text-danger">Could not load your files. Try refreshing.</p>}
      {!failed && files === null && <p className="text-sm text-ink/70">Loading…</p>}
      {files && files.length === 0 && (
        <p className="text-sm leading-relaxed">
          {hasUploads
            ? "Your uploads will appear here once they finish."
            : adminFiles.length > 0
              ? "Everything you add will appear here."
              : "Nothing here yet. Everything you add will appear in your MemoryBank."}
        </p>
      )}
      {deleteError && (
        <p role="alert" className="mb-2 text-sm text-danger">
          {deleteError}
        </p>
      )}
      {shown.length > 0 && (
        <ul className="divide-y-2 divide-orange/40 border-2 border-orange">
          {shown.map((f) => (
            // One line per file: picture, name over size, download, delete. Only the confirm step wraps.
            <li
              key={f.id}
              className={`flex items-center gap-3 px-3 py-2 text-sm ${confirmingId === f.id ? "flex-wrap" : ""}`}
            >
              <Named file={f} onPreview={setPreviewing} />
              {confirmingId !== f.id && <DownloadLink file={f} />}
              {confirmingId === f.id ? (
                <span className="flex w-full items-center justify-end gap-2 sm:w-auto">
                  <span className="text-xs font-bold text-danger">Delete this file?</span>
                  <button
                    type="button"
                    onClick={() => remove(f)}
                    disabled={deletingId !== null}
                    className={`${smallButton} border-danger! text-danger!`}
                  >
                    {deletingId === f.id ? "Deleting…" : "Delete"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingId(null)}
                    disabled={deletingId === f.id}
                    className={smallButton}
                  >
                    Keep
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingId(f.id);
                    setDeleteError(null);
                  }}
                  disabled={deletingId !== null}
                  aria-label={`Delete ${f.name}`}
                  title="Delete"
                  className={`flex h-10 w-10 shrink-0 items-center justify-center text-orange-ink enabled:hover:bg-tint enabled:hover:text-danger ${focusRing}`}
                >
                  <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                  </svg>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Pagination current={current} total={totalPages} label="Saved files pages" onChange={goTo} />
      {adminFiles.length > 0 && (
        <div className="mt-6">
          <h3 className="label mb-2">Admin Uploads ({adminFiles.length}):</h3>
          <ul className="divide-y-2 divide-orange/40 border-2 border-orange">
            {adminFiles
              .slice((adminCurrent - 1) * PAGE_SIZE, adminCurrent * PAGE_SIZE)
              .map((f) => (
                <li key={f.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <Named file={f} onPreview={setPreviewing} />
                  <DownloadLink file={f} />
                </li>
              ))}
          </ul>
          <Pagination
            current={adminCurrent}
            total={adminPages}
            label="Admin upload pages"
            onChange={setAdminPage}
          />
        </div>
      )}
      <Previewer
        items={[...(files ?? []), ...adminFiles].flatMap((f) => previewFor(f) ?? [])}
        openId={previewing}
        onChange={setPreviewing}
      />
    </section>
  );
}
