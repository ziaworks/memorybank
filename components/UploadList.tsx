"use client";

import { formatBytes } from "@/lib/format";
import type { JobView } from "@/lib/useUploader";

type Props = {
  jobs: JobView[];
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onClear: () => void;
};

const SOURCE_LABEL = { device: "Device", google: "Google Drive", dropbox: "Dropbox" } as const;

function statusText(j: JobView): string {
  switch (j.status) {
    case "queued":
      return "Waiting";
    case "uploading":
      return j.progress == null
        ? j.source === "google"
          ? "Fetching from Google Drive"
          : "Copying from Dropbox"
        : `${Math.round(j.progress * 100)}%`;
    case "done":
      return "Saved";
    case "cancelled":
      return "Cancelled";
    case "error":
      return j.error ?? "Failed";
  }
}

export default function UploadList({ jobs, onCancel, onRetry, onClear }: Props) {
  if (jobs.length === 0) return null;
  const hasFinished = jobs.some((j) => j.status === "done" || j.status === "cancelled");

  return (
    <section aria-label="Uploads" className="mb-6">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="label">Uploading:</h3>
        {hasFinished && (
          <button type="button" onClick={onClear} className="label underline-offset-4 hover:underline">
            Clear finished
          </button>
        )}
      </div>
      <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
        {jobs.map((j) => (
          <li key={j.id} className="border-2 border-orange px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{j.name}</p>
                <p className={`truncate text-xs ${j.status === "error" ? "text-danger" : "text-ink/70"}`}>
                  {SOURCE_LABEL[j.source]}
                  {j.size != null ? ` · ${formatBytes(j.size)}` : ""} · {statusText(j)}
                </p>
              </div>
              {(j.status === "queued" || j.status === "uploading") && (
                <button
                  type="button"
                  onClick={() => onCancel(j.id)}
                  aria-label={`Cancel ${j.name}`}
                  className="label shrink-0 px-2 py-2 text-sm hover:underline"
                >
                  Cancel
                </button>
              )}
              {(j.status === "error" || j.status === "cancelled") && (
                <button
                  type="button"
                  onClick={() => onRetry(j.id)}
                  aria-label={`Retry ${j.name}`}
                  className="label shrink-0 border-2 border-orange px-3 py-1.5 text-sm hover:bg-tint"
                >
                  Retry
                </button>
              )}
              {j.status === "done" && (
                <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-orange-ink" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
              )}
            </div>
            {j.status === "uploading" && (
              <div
                role="progressbar"
                aria-label={`Uploading ${j.name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={j.progress == null ? undefined : Math.round(j.progress * 100)}
                className="mt-2 h-2 overflow-hidden bg-tint"
              >
                {j.progress == null ? (
                  <div className="indeterminate h-full bg-orange" />
                ) : (
                  <div
                    className="h-full bg-orange transition-[width]"
                    style={{ width: `${Math.round(j.progress * 100)}%` }}
                  />
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
