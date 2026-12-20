/**
 * Browser-side helpers that push data into Drive: into the signed-in user's
 * MemoryBank, or where an admin says with `UploadInto`.
 */

/** A shared admin folder, or someone else's MemoryBank. */
export type UploadInto = { adminFolderId?: string; bankFolderId?: string };

export type Progress = (fraction: number | null) => void;

/** Upload a Blob/File straight to Google Drive via a server-issued resumable session. */
export async function uploadBlob(
  blob: Blob,
  name: string,
  onProgress: Progress,
  signal: AbortSignal,
  into?: UploadInto,
): Promise<string | undefined> {
  if (blob.size === 0) throw new Error("File is empty");

  const res = await fetch("/api/drive/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      mimeType: blob.type || "application/octet-stream",
      size: blob.size,
      ...into,
    }),
    signal,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error ?? `Could not start upload (${res.status})`);
  }
  const { uploadUrl } = (await res.json()) as { uploadUrl: string };

  let fileId: string | undefined;
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        return reject(new Error(`Upload failed (${xhr.status})`));
      }
      try {
        fileId = JSON.parse(xhr.responseText).id;
      } catch {
        // The file is saved either way. Only the admins' alert needs its id.
      }
      resolve();
    };
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.onabort = () => reject(new DOMException("Cancelled", "AbortError"));
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(blob);
  });
  onProgress(1);
  return fileId;
}

/** Ask the server to pull a Dropbox direct link into the folder. Gives the new file's id. */
export async function importFromDropbox(
  name: string,
  link: string,
  signal: AbortSignal,
  into?: UploadInto,
): Promise<string | undefined> {
  const res = await fetch("/api/drive/import-dropbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, link, ...into }),
    signal,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error ?? `Dropbox import failed (${res.status})`);
  }
  const saved = (await res.json().catch(() => ({}))) as { id?: string };
  return saved.id;
}
