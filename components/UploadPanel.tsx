"use client";

import { useCallback, useRef, useState } from "react";
import Dropzone from "@/components/Dropzone";
import RecentFiles from "@/components/RecentFiles";
import SourceButtons from "@/components/SourceButtons";
import UploadList from "@/components/UploadList";
import {
  dropboxConfigured,
  googleConfigured,
  pickFromDropbox,
  pickFromGoogleDrive,
} from "@/lib/pickers";
import { useUploader } from "@/lib/useUploader";

/** The uploader for your own MemoryBank. `below` sits under the uploader. */
export default function UploadPanel({ below }: { below?: React.ReactNode }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [busy, setBusy] = useState<"google" | "dropbox" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const onJobDone = useCallback(() => setRefreshKey((k) => k + 1), []);
  const { jobs, addFiles, addDriveFiles, addDropboxFiles, cancel, retry } = useUploader(onJobDone);

  const browse = () => inputRef.current?.click();

  async function connect(kind: "google" | "dropbox") {
    setNotice(null);
    setBusy(kind);
    try {
      if (kind === "google") addDriveFiles(await pickFromGoogleDrive());
      else addDropboxFiles(await pickFromDropbox());
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg !== "cancelled") {
        setNotice(
          `Could not connect to ${kind === "google" ? "Google Drive" : "Dropbox"}. ${msg}`.trim(),
        );
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    // grid-cols-1 keeps long file names from widening the column past the screen. On wide
    // screens "Your MemoryBank" stretches to match the left panel, which keeps its own height.
    <div className="mx-auto grid w-full max-w-xl grid-cols-1 gap-6 lg:max-w-none lg:grid-cols-2">
      <input
        ref={inputRef}
        type="file"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) addFiles(files);
          e.target.value = ""; // allow re-selecting the same file
        }}
      />

      <div className="flex min-w-0 flex-col gap-6 lg:self-start">
        <section className="panel" aria-labelledby="add-heading">
          <h2 id="add-heading" className="panel-head font-medium">
            Add your memories
          </h2>
          <div className="p-4 sm:p-5">
            <div className="flex flex-col gap-4">
              <div className="max-sm:order-2">
                <Dropzone onFiles={addFiles} onBrowse={browse} />
              </div>
              <div className="max-sm:order-1">
                <SourceButtons
                  onDevice={browse}
                  onGoogle={() => connect("google")}
                  onDropbox={() => connect("dropbox")}
                  googleEnabled={googleConfigured}
                  dropboxEnabled={dropboxConfigured}
                  busy={busy}
                />
              </div>
            </div>
            {notice && (
              <p role="alert" className="mt-3 text-sm text-danger">
                {notice}
              </p>
            )}
          </div>
        </section>
        {below}
      </div>

      <section className="panel" aria-labelledby="folder-heading">
        <h2 id="folder-heading" className="panel-head font-medium">
          Your MemoryBank
        </h2>
        <div className="p-4 sm:p-5">
          <UploadList jobs={jobs} onCancel={cancel} onRetry={retry} />
          <RecentFiles refreshKey={refreshKey} hasUploads={jobs.length > 0} />
        </div>
      </section>
    </div>
  );
}
