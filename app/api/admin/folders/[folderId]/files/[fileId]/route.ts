import { requireAdmin } from "@/lib/admin";
import { fetchFileContent, findSharedFolder } from "@/lib/drive";
import { fileResponse } from "@/lib/file-response";

export const maxDuration = 300;

/** A file in a shared admin folder, for any admin to view or (?download=1) save. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ folderId: string; fileId: string }> },
) {
  if (!(await requireAdmin())) return new Response("Not allowed", { status: 403 });
  try {
    const { folderId, fileId } = await params;
    if (!(await findSharedFolder(folderId))) return new Response("Not found", { status: 404 });
    // Only files directly in the folder, never ones in a MemoryBank inside it.
    const file = await fetchFileContent(folderId, fileId, req.headers.get("range"));
    if (!file) return new Response("That file can't be opened here.", { status: 404 });

    return fileResponse(file, new URL(req.url).searchParams.has("download"));
  } catch (err) {
    console.error("[admin/folders file]", err);
    return new Response("Could not open that file.", { status: 500 });
  }
}
