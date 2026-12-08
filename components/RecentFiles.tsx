"use client";

import { useEffect, useRef, useState } from "react";
import { formatBytes } from "@/lib/format";

const PAGE_SIZE = 25;

type FileRow = {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  hasThumbnail: boolean;
};

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink";
const smallButton = `min-h-10 min-w-10 border-2 border-orange px-3 text-sm font-bold text-orange-ink transition enabled:hover:bg-tint disabled:cursor-not-allowed disabled:opacity-45 ${focusRing}`;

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

/** Page numbers to offer, with "gap" where some are skipped. */
function pageList(current: number, total: number): (number | "gap")[] {
  const wanted = Array.from({ length: total }, (_, i) => i + 1).filter(
    (n) => total <= 7 || n === 1 || n === total || Math.abs(n - current) <= 1,
  );
  return wanted.flatMap((n, i) => (i > 0 && n - wanted[i - 1] > 1 ? ["gap" as const, n] : [n]));
}

export default function RecentFiles({
  refreshKey,
  hasUploads,
}: {
  refreshKey: number;
  hasUploads: boolean;
}) {
  const [files, setFiles] = useState<FileRow[] | null>(null);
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
        const data = (await res.json()) as { files: FileRow[] };
        if (!cancelled) {
          setFiles(data.files);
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
            : "Nothing here yet. Everything you add will appear in this folder."}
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
            // One line per file: picture, name over size, delete. Only the confirm step wraps.
            <li
              key={f.id}
              className={`flex items-center gap-3 px-3 py-2 text-sm ${confirmingId === f.id ? "flex-wrap" : ""}`}
            >
              <Thumbnail file={f} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium" title={f.name}>
                  {f.name}
                </span>
                <span className="block text-xs text-ink/70">{formatBytes(f.size)}</span>
              </span>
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
      {totalPages > 1 && (
        <nav aria-label="Saved files pages" className="mt-3 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => goTo(current - 1)}
            disabled={current === 1}
            aria-label="Previous page"
            className={smallButton}
          >
            ‹
          </button>
          {pageList(current, totalPages).map((n, i) =>
            n === "gap" ? (
              <span key={`gap-${i}`} className="self-center px-1 text-orange-ink">
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                onClick={() => goTo(n)}
                aria-label={`Page ${n}`}
                aria-current={n === current ? "page" : undefined}
                className={`${smallButton} ${n === current ? "bg-orange-deep text-ink!" : ""}`}
              >
                {n}
              </button>
            ),
          )}
          <button
            type="button"
            onClick={() => goTo(current + 1)}
            disabled={current === totalPages}
            aria-label="Next page"
            className={smallButton}
          >
            ›
          </button>
        </nav>
      )}
    </section>
  );
}
