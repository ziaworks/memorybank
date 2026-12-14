export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let n = bytes / 1024;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n >= 100 ? n.toFixed(0) : n.toFixed(1)} ${units[i]}`;
}

/** Every file can be saved except Google items with nothing to export, like Forms. */
export function canDownload(mimeType: string): boolean {
  return (
    !mimeType.startsWith("application/vnd.google-apps") ||
    /\.(document|spreadsheet|presentation|drawing)$/.test(mimeType)
  );
}

/** What the previewer can show on the page, or null for anything else. */
export function previewKind(mimeType: string): "image" | "video" | null {
  if (/^image\/(jpeg|png|gif|webp|bmp|heic|heif|tiff)$/.test(mimeType)) return "image";
  return mimeType.startsWith("video/") ? "video" : null;
}

/** The most one .zip download holds, so it can finish in the time a server is given. */
export const ZIP_LIMIT_BYTES = 2 * 1024 ** 3;
