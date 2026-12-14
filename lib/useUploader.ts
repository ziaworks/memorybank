"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { importFromDropbox, uploadBlob } from "@/lib/upload";
import {
  downloadDriveFile,
  type PickedDriveFile,
  type PickedDropboxFile,
} from "@/lib/pickers";

export type JobStatus = "queued" | "uploading" | "done" | "error" | "cancelled";

export type JobView = {
  id: string;
  name: string;
  size: number | null;
  source: "device" | "google" | "dropbox";
  status: JobStatus;
  /** 0..1, or null when the size of the work is unknown. */
  progress: number | null;
  error?: string;
};

type JobInternal = {
  run: (setProgress: (p: number | null) => void, signal: AbortSignal) => Promise<void>;
  controller?: AbortController;
};

const CONCURRENCY = 3;
// How long a finished file stays on the list.
const CLEAR_AFTER_MS = 2000;

export function useUploader(
  onJobDone?: () => void,
  adminFolderId?: string,
  bankFolderId?: string,
) {
  const [jobs, setJobs] = useState<JobView[]>([]);
  const internals = useRef(new Map<string, JobInternal>());
  const queue = useRef<string[]>([]);
  const active = useRef(0);
  const clearTimers = useRef(new Map<string, number>());
  const onDone = useRef(onJobDone);
  useEffect(() => {
    onDone.current = onJobDone;
  }, [onJobDone]);

  const patch = useCallback((id: string, p: Partial<JobView>) => {
    setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...p } : j)));
  }, []);

  const clearSoon = useCallback((id: string) => {
    const timer = window.setTimeout(() => {
      internals.current.delete(id);
      clearTimers.current.delete(id);
      setJobs((prev) => prev.filter((j) => j.id !== id));
    }, CLEAR_AFTER_MS);
    clearTimers.current.set(id, timer);
  }, []);

  const pump = useCallback(function pumpQueue() {
    while (active.current < CONCURRENCY && queue.current.length > 0) {
      const id = queue.current.shift()!;
      const job = internals.current.get(id);
      if (!job) continue;
      active.current++;
      const controller = new AbortController();
      job.controller = controller;
      patch(id, { status: "uploading", progress: 0, error: undefined });
      job
        .run((p) => patch(id, { progress: p }), controller.signal)
        .then(() => {
          patch(id, { status: "done", progress: 1 });
          clearSoon(id);
          onDone.current?.();
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) {
            patch(id, { status: "cancelled" });
            clearSoon(id);
          } else {
            patch(id, {
              status: "error",
              error: err instanceof Error ? err.message : "Upload failed",
            });
          }
        })
        .finally(() => {
          active.current--;
          pumpQueue();
        });
    }
  }, [patch, clearSoon]);

  const enqueue = useCallback(
    (view: Omit<JobView, "id" | "status" | "progress">, run: JobInternal["run"]) => {
      const id = crypto.randomUUID();
      internals.current.set(id, { run });
      setJobs((prev) => [{ ...view, id, status: "queued", progress: 0 }, ...prev]);
      queue.current.push(id);
      pump();
    },
    [pump],
  );

  const addFiles = useCallback(
    (files: File[]) => {
      for (const file of files) {
        enqueue(
          { name: file.name, size: file.size, source: "device" },
          (setProgress, signal) =>
            uploadBlob(file, file.name, setProgress, signal, { adminFolderId, bankFolderId }),
        );
      }
    },
    [enqueue, adminFolderId, bankFolderId],
  );

  const addDriveFiles = useCallback(
    (files: PickedDriveFile[]) => {
      for (const f of files) {
        enqueue(
          { name: f.name, size: f.sizeBytes ?? null, source: "google" },
          async (setProgress, signal) => {
            setProgress(null); // fetching from Google Drive
            const { blob, name } = await downloadDriveFile(f, signal);
            setProgress(0);
            await uploadBlob(blob, name, setProgress, signal, { adminFolderId, bankFolderId });
          },
        );
      }
    },
    [enqueue, adminFolderId, bankFolderId],
  );

  const addDropboxFiles = useCallback(
    (files: PickedDropboxFile[]) => {
      for (const f of files) {
        enqueue(
          { name: f.name, size: f.bytes, source: "dropbox" },
          async (setProgress, signal) => {
            setProgress(null); // server-side copy: no byte progress available
            await importFromDropbox(f.name, f.link, signal, { adminFolderId, bankFolderId });
          },
        );
      }
    },
    [enqueue, adminFolderId, bankFolderId],
  );

  const cancel = useCallback(
    (id: string) => {
      const job = internals.current.get(id);
      if (!job) return;
      const qi = queue.current.indexOf(id);
      if (qi >= 0) {
        queue.current.splice(qi, 1);
        patch(id, { status: "cancelled" });
        clearSoon(id);
      } else {
        job.controller?.abort();
      }
    },
    [patch, clearSoon],
  );

  const retry = useCallback(
    (id: string) => {
      // A cancelled file retried in time stays on the list.
      window.clearTimeout(clearTimers.current.get(id));
      patch(id, { status: "queued", progress: 0, error: undefined });
      queue.current.push(id);
      pump();
    },
    [patch, pump],
  );

  return { jobs, addFiles, addDriveFiles, addDropboxFiles, cancel, retry };
}
