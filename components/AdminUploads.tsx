"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { DropboxLogo, GoogleDriveLogo } from "@/components/BrandLogos";
import FileBrowser from "@/components/FileBrowser";
import UploadList from "@/components/UploadList";
import { smallButton } from "@/components/ui";
import { dropboxConfigured, googleConfigured } from "@/lib/pickers";
import { usePickers } from "@/lib/usePickers";
import { useUploader } from "@/lib/useUploader";

type Files = React.ComponentProps<typeof FileBrowser>["files"];

/**
 * What admins have added to someone's MemoryBank, and adding more. It all goes
 * in an "Admin Uploads" folder inside it.
 */
export default function AdminUploads({
  from,
  folderId,
  filesUrl,
  files,
  readOnly = false,
}: {
  /** Whether this is someone's own MemoryBank or a folder without a user. */
  from: "people" | "banks";
  /** The MemoryBank being added to. */
  folderId: string;
  filesUrl: string;
  files: Files;
  /** A viewer is looking: the buttons are shown, and say they can't be used. */
  readOnly?: boolean;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const onJobDone = useCallback(() => router.refresh(), [router]);
  const { jobs, addFiles, addDriveFiles, addDropboxFiles, cancel, retry } = useUploader(
    onJobDone,
    undefined,
    folderId,
  );

  const { busy, connect } = usePickers({ addDriveFiles, addDropboxFiles, setNotice });

  const importButton = `${smallButton} flex w-12 items-center justify-center`;

  return (
    // The whole box takes dropped files.
    <section
      className={`panel ${dragging ? "bg-tint!" : ""}`}
      aria-labelledby="admin-uploads-heading"
      onDragOver={(e) => {
        if (readOnly || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (readOnly) return;
        const dropped = Array.from(e.dataTransfer.files);
        if (dropped.length) addFiles(dropped);
      }}
    >
      <h2 id="admin-uploads-heading" className="panel-head font-medium">
        Admin Uploads ({files.length})
      </h2>
      <div className="p-3 sm:p-5">
        <input
          ref={inputRef}
          type="file"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const chosen = Array.from(e.target.files ?? []);
            if (chosen.length) addFiles(chosen);
            e.target.value = ""; // allow re-selecting the same file
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-edit
            onClick={() => inputRef.current?.click()}
            className={`${smallButton} border-brown! bg-orange-deep px-5 text-ink!`}
          >
            Upload files
          </button>
          <span className="ml-auto flex gap-2">
            <button
              type="button"
              data-edit
              onClick={() => connect("google")}
              disabled={!googleConfigured || busy === "google"}
            aria-label="Add from Google Drive"
              className={importButton}
            >
              <GoogleDriveLogo className="h-5" />
            </button>
            <button
              type="button"
              data-edit
              onClick={() => connect("dropbox")}
              disabled={!dropboxConfigured || busy === "dropbox"}
            aria-label="Add from Dropbox"
              className={importButton}
            >
              <DropboxLogo className="h-5" />
            </button>
          </span>
        </div>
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
        <div className="mt-4">
          {files.length > 0 ? (
            <FileBrowser filesUrl={filesUrl} files={files} zip={{ from, folderId }} />
          ) : (
            <p className="border-2 border-dashed border-orange/60 px-4 py-6 text-center text-ink/70">
              {readOnly
                ? "Nothing added by admins yet."
                : "Nothing added by admins yet. Drop files in this box, or use Upload files."}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
