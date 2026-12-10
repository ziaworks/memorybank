"use client";

type Props = {
  onDevice: () => void;
  onGoogle: () => void;
  onDropbox: () => void;
  googleEnabled: boolean;
  dropboxEnabled: boolean;
  busy: "google" | "dropbox" | null;
};

const base =
  "flex min-h-12 items-center justify-center gap-1.5 whitespace-nowrap px-1 py-3 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink disabled:cursor-not-allowed disabled:opacity-45 sm:gap-2 sm:px-5 sm:text-base";

const secondary = `${base} border-2 border-orange bg-cream font-bold italic text-orange-ink enabled:hover:bg-tint`;

export default function SourceButtons({
  onDevice,
  onGoogle,
  onDropbox,
  googleEnabled,
  dropboxEnabled,
  busy,
}: Props) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <button
        type="button"
        onClick={onDevice}
        className={`${base} col-span-2 border-2 border-brown bg-orange-deep font-semibold text-ink hover:bg-orange`}
      >
        <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="7" y="2" width="10" height="20" rx="2" />
          <path d="M11 18h2" />
        </svg>
        Phone or computer
      </button>
      <button
        type="button"
        onClick={onGoogle}
        disabled={!googleEnabled || busy === "google"}
        title={googleEnabled ? undefined : "Google Drive is not configured yet"}
        className={secondary}
      >
        <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 shrink-0 max-[359px]:hidden" fill="currentColor">
          <path d="M8.2 3h7.6l6.2 10.8h-7.6zM7.1 4.9 1 15.5l3.8 6.5 6.1-10.6zM6 19.5h12.2l3.8-6.5H9.8z" />
        </svg>
        {busy === "google" ? "Opening…" : "Google Drive"}
      </button>
      <button
        type="button"
        onClick={onDropbox}
        disabled={!dropboxEnabled || busy === "dropbox"}
        title={dropboxEnabled ? undefined : "Dropbox is not configured yet"}
        className={secondary}
      >
        <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 shrink-0 max-[359px]:hidden" fill="currentColor">
          <path d="m6 2 6 3.9L6 9.8 0 5.9zm12 0 6 3.9-6 3.9-6-3.9zM0 13.7l6-3.9 6 3.9-6 3.9zm18-3.9 6 3.9-6 3.9-6-3.9zM6 18.8l6-3.9 6 3.9-6 3.9z" />
        </svg>
        {busy === "dropbox" ? "Opening…" : "Dropbox"}
      </button>
    </div>
  );
}
