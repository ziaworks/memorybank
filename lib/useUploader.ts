"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { importFromDropbox, uploadBlob, type UploadInto } from "@/lib/upload";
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
  /** Gives the new file's id when it is known, so the admins can be told. */
  run: (setProgress: (p: number | null) => void, signal: AbortSignal) => Promise<string | undefined>;
  /** Where the file goes, to report it to the right place. */
  into: UploadInto;
  controller?: AbortController;
};

const CONCURRENCY = 3;
// How long a finished file stays on the list.
const CLEAR_AFTER_MS = 2000;
// How long to wait for more files before telling the admins, so a batch is one email.
const ANNOUNCE_AFTER_MS = 4000;
const ANNOUNCE_AT_ONCE = 100;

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
  // Finished files the admins haven't been told about, by where they went.
  const finished = useRef(new Map<string, { into: UploadInto; ids: string[] }>());
  const announceTimer = useRef<number | undefined>(undefined);
  const onDone = useRef(onJobDone);
  useEffect(() => {
    onDone.current = onJobDone;
  }, [onJobDone]);

  // Tells the server what was just uploaded, so the admins' next hourly email lists it.
  const announce = useCallback(() => {
    window.clearTimeout(announceTimer.current);
    for (const { into, ids } of finished.current.values()) {
      for (let i = 0; i < ids.length; i += ANNOUNCE_AT_ONCE) {
        fetch("/api/drive/uploaded", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: ids.slice(i, i + ANNOUNCE_AT_ONCE), ...into }),
          keepalive: true,
        }).catch(() => {});
      }
    }
    finished.current.clear();
  }, []);

  // Leaving the page sends what is waiting.
  useEffect(() => {
    window.addEventListener("pagehide", announce);
    return () => {
      window.removeEventListener("pagehide", announce);
      announce();
    };
  }, [announce]);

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
        .then((fileId) => {
          if (fileId) {
            const key = `${job.into.adminFolderId ?? ""}|${job.into.bankFolderId ?? ""}`;
            const group = finished.current.get(key) ?? { into: job.into, ids: [] };
            group.ids.push(fileId);
            finished.current.set(key, group);
          }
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
          // Once the whole batch is done, a short wait for more, then one report.
          window.clearTimeout(announceTimer.current);
          announceTimer.current = window.setTimeout(() => {
            if (active.current === 0 && queue.current.length === 0) announce();
          }, ANNOUNCE_AFTER_MS);
        });
    }
  }, [patch, clearSoon, announce]);

  const enqueue = useCallback(
    (view: Omit<JobView, "id" | "status" | "progress">, run: JobInternal["run"], into: UploadInto) => {
      const id = crypto.randomUUID();
      internals.current.set(id, { run, into });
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
          { adminFolderId, bankFolderId },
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
            return uploadBlob(blob, name, setProgress, signal, { adminFolderId, bankFolderId });
          },
          { adminFolderId, bankFolderId },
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
            return importFromDropbox(f.name, f.link, signal, { adminFolderId, bankFolderId });
          },
          { adminFolderId, bankFolderId },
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
