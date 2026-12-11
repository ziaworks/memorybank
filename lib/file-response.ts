import "server-only";

// Types a browser can show without being able to run anything. Everything else
// (web pages and SVG included) is only ever downloaded.
const VIEWABLE = /^(image\/(jpeg|png|gif|webp|bmp|heic|heif|tiff)|video\/[\w.+-]+|audio\/[\w.+-]+|application\/pdf)$/;

/** Sends one file from Drive to the browser, to look at or to save. */
export function fileResponse(
  file: { name: string; mimeType: string; res: Response },
  download: boolean,
): Response {
  const viewable = VIEWABLE.test(file.mimeType);
  const save = download || !viewable;
  const headers = new Headers({
    "Content-Type": viewable ? file.mimeType : "application/octet-stream",
    "Content-Disposition": `${save ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  for (const name of ["content-length", "content-range", "accept-ranges"]) {
    const value = file.res.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(file.res.body, { status: file.res.status, headers });
}
