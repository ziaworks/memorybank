import { requireAdmin } from "@/lib/admin";
import { fetchFileContent, findPersonFolder } from "@/lib/drive";

export const maxDuration = 300;

// Types a browser can show without being able to run anything. Everything else
// (web pages and SVG included) is only ever downloaded.
const VIEWABLE = /^(image\/(jpeg|png|gif|webp|bmp|heic|heif|tiff)|video\/[\w.+-]+|audio\/[\w.+-]+|application\/pdf)$/;

/** One of a person's files, for an admin to view or (?download=1) save. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ folderId: string; fileId: string }> },
) {
  if (!(await requireAdmin())) return new Response("Not allowed", { status: 403 });
  try {
    const { folderId, fileId } = await params;
    if (!(await findPersonFolder(folderId))) return new Response("Not found", { status: 404 });
    // Range requests let videos start playing and skip around.
    const file = await fetchFileContent(folderId, fileId, req.headers.get("range"));
    if (!file) return new Response("That file can't be opened here.", { status: 404 });

    const viewable = VIEWABLE.test(file.mimeType);
    const download = !viewable || new URL(req.url).searchParams.has("download");
    const headers = new Headers({
      "Content-Type": viewable ? file.mimeType : "application/octet-stream",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    for (const name of ["content-length", "content-range", "accept-ranges"]) {
      const value = file.res.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(file.res.body, { status: file.res.status, headers });
  } catch (err) {
    console.error("[admin/people file]", err);
    return new Response("Could not open that file.", { status: 500 });
  }
}
