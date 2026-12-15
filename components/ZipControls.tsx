"use client";

import { smallButton } from "@/components/ui";
import { formatBytes, ZIP_LIMIT_BYTES } from "@/lib/format";

/** Which folder's files are being zipped. */
export type ZipFrom = { from: "people" | "banks" | "folders"; folderId: string };

/** The tick box beside a file. */
export function ZipCheckbox({
  name,
  checked,
  onChange,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label={`Select ${name}`}
      checked={checked}
      onChange={onChange}
      className="h-5 w-5 cursor-pointer accent-orange"
    />
  );
}

/** "Select all", and a button that saves what is ticked as one .zip once something is. */
export default function ZipControls({
  zip,
  files,
  selected,
  onSelected,
}: {
  zip: ZipFrom;
  /** Every file that can be downloaded. */
  files: { id: string; size: number | null }[];
  selected: ReadonlySet<string>;
  onSelected: (ids: Set<string>) => void;
}) {
  if (files.length === 0) return null;
  // A file can leave the list while it is still ticked.
  const ticked = files.filter((f) => selected.has(f.id));
  const tooBig = ticked.reduce((total, f) => total + (f.size ?? 0), 0) > ZIP_LIMIT_BYTES;

  return (
    <form
      method="post"
      action="/api/admin/zip"
      className="flex flex-wrap items-center justify-between gap-2"
    >
      <input type="hidden" name="from" value={zip.from} />
      <input type="hidden" name="folderId" value={zip.folderId} />
      {ticked.map((f) => (
        <input key={f.id} type="hidden" name="id" value={f.id} />
      ))}
      <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-bold">
        <input
          type="checkbox"
          checked={ticked.length === files.length}
          ref={(box) => {
            if (box) box.indeterminate = ticked.length > 0 && ticked.length < files.length;
          }}
          onChange={() =>
            onSelected(new Set(ticked.length === files.length ? [] : files.map((f) => f.id)))
          }
          className="h-5 w-5 cursor-pointer accent-orange"
        />
        Select all
      </label>
      {ticked.length > 0 ? (
        <button type="submit" disabled={tooBig} className={smallButton}>
          Download {ticked.length} selected (.zip)
        </button>
      ) : (
        <span className="text-sm text-ink/70">Select files to download</span>
      )}
      {tooBig && (
        <p role="status" className="w-full text-sm text-danger">
          One zip holds up to {formatBytes(ZIP_LIMIT_BYTES)}. Select fewer files.
        </p>
      )}
    </form>
  );
}

/** `ids` with `id` ticked or unticked. */
export function toggled(ids: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(ids);
  if (!next.delete(id)) next.add(id);
  return next;
}
