"use client";

import { useEffect, useState } from "react";
import { formatBytes, formatDate } from "@/lib/format";

type FileRow = {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  createdTime: string;
};

export default function RecentFiles({
  refreshKey,
  hasUploads,
}: {
  refreshKey: number;
  hasUploads: boolean;
}) {
  const [files, setFiles] = useState<FileRow[] | null>(null);
  const [failed, setFailed] = useState(false);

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

  return (
    <section aria-label="Your saved files">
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
      {files && files.length > 0 && (
        <ul className="max-h-72 divide-y-2 divide-orange/40 overflow-y-auto border-2 border-orange">
          {files.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="min-w-0 truncate font-medium">{f.name}</span>
              <span className="shrink-0 text-xs text-ink/70">
                {formatBytes(f.size)}
                {f.size != null && f.createdTime ? " · " : ""}
                {formatDate(f.createdTime)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
