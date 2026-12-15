"use client";

import { useEffect, useState } from "react";
import {
  pickFromDropbox,
  pickFromGoogleDrive,
  preloadPickers,
  type PickedDriveFile,
  type PickedDropboxFile,
} from "@/lib/pickers";

/**
 * The Google Drive and Dropbox buttons: which one is opening, and what to do with
 * the files picked. Their scripts load when the page does, so a click can open
 * the window at once.
 */
export function usePickers({
  addDriveFiles,
  addDropboxFiles,
  setNotice,
}: {
  addDriveFiles: (files: PickedDriveFile[]) => void;
  addDropboxFiles: (files: PickedDropboxFile[]) => void;
  setNotice: (notice: string | null) => void;
}) {
  const [busy, setBusy] = useState<"google" | "dropbox" | null>(null);

  useEffect(() => preloadPickers(), []);

  // Calls the picker before anything awaits, so it still counts as the click.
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

  return { busy, connect };
}
