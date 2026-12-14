"use client";

import { useEffect, useRef, useState } from "react";
import { focusRing, smallButton } from "@/components/ui";
import { previewKind } from "@/lib/format";

export type Preview = {
  id: string;
  name: string;
  kind: "image" | "video";
  /** Where the file itself is shown from. */
  src: string;
  /** A large picture Drive made of it, for photos a browser can't draw (iPhone HEIC). */
  fallback?: string;
  downloadUrl: string;
};

/**
 * The preview of one file, or null if it isn't a photo or video. `url` is where
 * its thumbnail hangs from; the other two are the file to look at and to save.
 */
export function previewOf(
  file: { id: string; name: string; mimeType: string },
  url: string,
  src = url,
  downloadUrl = `${url}?download=1`,
): Preview | null {
  const kind = previewKind(file.mimeType);
  if (!kind) return null;
  const fallback = kind === "image" ? `${url}/thumbnail?large=1` : undefined;
  return { id: file.id, name: file.name, kind, src, fallback, downloadUrl };
}

function Media({ item }: { item: Preview }) {
  // 0: the file itself, 1: Drive's picture of it, 2: neither would show.
  const [step, setStep] = useState(0);
  const failed = () => setStep((s) => (s === 0 && item.fallback ? 1 : 2));
  const box = "max-h-[calc(100dvh-13rem)] max-w-full";

  if (step === 2) {
    return (
      <p className="px-6 py-12 text-center text-ink/75">
        This {item.kind === "video" ? "video" : "photo"} can&rsquo;t be shown here. Download it to
        see it.
      </p>
    );
  }
  if (item.kind === "video") {
    return (
      <video src={item.src} controls autoPlay playsInline onError={failed} className={box} />
    );
  }
  return (
    // next/image cannot be used: its optimizer would not send the sign-in cookie.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={step === 1 ? item.fallback : item.src}
      alt={item.name}
      onError={failed}
      className={`${box} object-contain`}
    />
  );
}

/**
 * Photos and videos shown over the page, one at a time, with arrows to the
 * others in the same list. `openId` is the one to show, or null for none.
 */
export default function Previewer({
  items,
  openId,
  onChange,
}: {
  items: Preview[];
  openId: string | null;
  onChange: (id: string | null) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const index = items.findIndex((i) => i.id === openId);
  const item = index >= 0 ? items[index] : null;
  const open = item !== null;

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);

  if (!item) return null;

  const go = (by: number) => onChange(items[(index + by + items.length) % items.length].id);
  const many = items.length > 1;

  return (
    <dialog
      ref={dialog}
      aria-label={item.name}
      onClose={() => onChange(null)}
      // A click on the dimmed page around it closes it.
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      onKeyDown={(e) => {
        // Left and right skip through a playing video instead.
        if (!many || e.target instanceof HTMLVideoElement) return;
        if (e.key === "ArrowLeft") go(-1);
        if (e.key === "ArrowRight") go(1);
      }}
      className="panel m-auto max-h-[calc(100dvh-1rem)] w-[min(60rem,calc(100%-1rem))] max-w-none text-ink backdrop:bg-ink/80"
    >
      <div className="flex items-center gap-3 px-3 py-2">
        <p className="min-w-0 flex-1 truncate font-bold" title={item.name}>
          {item.name}
        </p>
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          aria-label="Close preview"
          className={smallButton}
        >
          ✕
        </button>
      </div>
      <div className="flex min-h-40 items-center justify-center bg-tint">
        {/* Keyed so nothing is left over from the file before. */}
        <Media key={item.id} item={item} />
      </div>
      <div className="flex items-center justify-between gap-3 px-3 py-2">
        {many ? (
          <button type="button" onClick={() => go(-1)} aria-label="Previous" className={smallButton}>
            ‹
          </button>
        ) : (
          <span />
        )}
        <span className="flex items-center gap-4 text-sm">
          {many && (
            <span className="text-ink/70">
              {index + 1} of {items.length}
            </span>
          )}
          <a
            href={item.downloadUrl}
            className={`font-bold text-orange-ink underline underline-offset-4 ${focusRing}`}
          >
            Download
          </a>
        </span>
        {many ? (
          <button type="button" onClick={() => go(1)} aria-label="Next" className={smallButton}>
            ›
          </button>
        ) : (
          <span />
        )}
      </div>
    </dialog>
  );
}
