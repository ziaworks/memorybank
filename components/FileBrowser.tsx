"use client";

import { useRef, useState } from "react";
import Pagination from "@/components/Pagination";
import Previewer, { previewOf } from "@/components/Previewer";
import { focusRing } from "@/components/ui";
import ZipControls, { toggled, ZipCheckbox, type ZipFrom } from "@/components/ZipControls";
import { canDownload, formatBytes } from "@/lib/format";

const PAGE_SIZE = 24;

type FileRow = {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  hasThumbnail: boolean;
};

function Picture({ file, src }: { file: FileRow; src: string }) {
  const [broken, setBroken] = useState(false);
  if (!file.hasThumbnail || broken) {
    const extension = file.name.includes(".") ? file.name.split(".").pop()!.slice(0, 4) : "file";
    return (
      <span className="flex aspect-square w-full items-center justify-center bg-tint text-lg font-bold uppercase text-orange-ink">
        {extension}
      </span>
    );
  }
  return (
    // next/image cannot be used: its optimizer would not send the sign-in cookie.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setBroken(true)}
      className="aspect-square w-full bg-tint object-cover"
    />
  );
}

/**
 * A folder's files: look or download, nothing else. `filesUrl` is where each one
 * is served from, followed by its id. `zip` lets an admin take several at once.
 */
export default function FileBrowser({
  filesUrl,
  files,
  zip,
}: {
  filesUrl: string;
  files: FileRow[];
  zip?: ZipFrom;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const totalPages = Math.max(1, Math.ceil(files.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);

  if (files.length === 0) {
    return <p className="py-4 text-center text-ink/70">Nothing has been added yet.</p>;
  }

  return (
    <div ref={top}>
      {zip && (
        <div className="mb-3">
          <ZipControls
            zip={zip}
            files={files.filter((f) => canDownload(f.mimeType))}
            selected={selected}
            onSelected={setSelected}
          />
        </div>
      )}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {files.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((f) => {
          const url = `${filesUrl}/${f.id}`;
          const openable = canDownload(f.mimeType);
          const preview = previewOf(f, url);
          const picture = <Picture file={f} src={`${url}/thumbnail`} />;
          return (
            <li key={f.id} className="relative flex min-w-0 flex-col border-2 border-orange">
              {zip && openable && (
                <label className="absolute left-0 top-0 z-10 flex h-10 w-10 cursor-pointer items-center justify-center bg-cream/85">
                  <ZipCheckbox
                    name={f.name}
                    checked={selected.has(f.id)}
                    onChange={() => setSelected(toggled(selected, f.id))}
                  />
                </label>
              )}
              {preview ? (
                <button
                  type="button"
                  onClick={() => setPreviewing(f.id)}
                  aria-label={`Preview ${f.name}`}
                  className={`relative block w-full cursor-zoom-in hover:opacity-85 ${focusRing}`}
                >
                  {picture}
                  {preview.kind === "video" && (
                    <span
                      aria-hidden
                      className="absolute inset-0 m-auto flex h-12 w-12 items-center justify-center rounded-full bg-ink/60 text-cream"
                    >
                      ▶
                    </span>
                  )}
                </button>
              ) : openable ? (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener"
                  aria-label={`Open ${f.name}`}
                  className={`block hover:opacity-85 ${focusRing}`}
                >
                  {picture}
                </a>
              ) : (
                picture
              )}
              <div className="border-t-2 border-orange px-2 pt-2 text-sm">
                <p className="truncate font-bold" title={f.name}>
                  {f.name}
                </p>
                <div className="flex min-h-10 items-center justify-between gap-2">
                  <span className="text-xs text-ink/70">{formatBytes(f.size)}</span>
                  {openable && (
                    <a
                      href={`${url}?download=1`}
                      aria-label={`Download ${f.name}`}
                      className={`flex min-h-10 items-center font-bold text-orange-ink hover:underline ${focusRing}`}
                    >
                      Download
                    </a>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <Previewer
        items={files.flatMap((f) => previewOf(f, `${filesUrl}/${f.id}`) ?? [])}
        openId={previewing}
        onChange={setPreviewing}
      />
      <Pagination
        current={current}
        total={totalPages}
        label="File pages"
        onChange={(n) => {
          setPage(n);
          top.current?.scrollIntoView({ block: "start" });
        }}
      />
    </div>
  );
}
