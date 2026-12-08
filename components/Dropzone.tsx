"use client";

import { useState } from "react";

type Props = {
  onFiles: (files: File[]) => void;
  onBrowse: () => void;
};

export default function Dropzone({ onFiles, onBrowse }: Props) {
  const [over, setOver] = useState(false);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Choose files to upload, or drag and drop them here"
      onClick={onBrowse}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onBrowse();
        }
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length) onFiles(files);
      }}
      className={[
        "group flex min-h-44 cursor-pointer flex-col items-center justify-center gap-3 border-2 border-dashed border-orange px-6 py-8 text-center transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink sm:min-h-60",
        over ? "bg-tint" : "bg-cream hover:bg-tint/60",
      ].join(" ")}
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="h-10 w-10 text-orange transition group-hover:-translate-y-0.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" />
        <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
      </svg>
      <p className="title text-2xl leading-tight sm:text-3xl">
        <span className="hidden sm:inline">Drop your memories here</span>
        <span className="sm:hidden">Tap to add memories</span>
      </p>
      <p className="max-w-xs text-sm leading-relaxed sm:text-base">
        <span className="hidden sm:inline">
          Drag in as many photos, videos and files as you like, or click to browse.
        </span>
        <span className="sm:hidden">Photos, videos and files, as many as you like.</span>
      </p>
    </div>
  );
}
