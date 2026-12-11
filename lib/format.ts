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
