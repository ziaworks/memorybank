import { requireAdmin } from "@/lib/admin";
import { fetchFileContent, findBank } from "@/lib/drive";
import { fileResponse } from "@/lib/file-response";

export const maxDuration = 300;

/** A file in a MemoryBank folder with no user of its own, to view or (?download=1) save. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ folderId: string; fileId: string }> },
) {
  if (!(await requireAdmin())) return new Response("Not allowed", { status: 403 });
  try {
    const { folderId, fileId } = await params;
    if (!(await findBank(folderId))) return new Response("Not found", { status: 404 });
    const file = await fetchFileContent(folderId, fileId, req.headers.get("range"), {
      withAdminUploads: true,
    });
    if (!file) return new Response("That file can't be opened here.", { status: 404 });

    return fileResponse(file, new URL(req.url).searchParams.has("download"));
  } catch (err) {
    console.error("[admin/banks file]", err);
    return new Response("Could not open that file.", { status: 500 });
  }
}
