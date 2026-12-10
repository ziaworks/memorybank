import { requireAdmin } from "@/lib/admin";
import { fetchThumbnail, findPersonFolder } from "@/lib/drive";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ folderId: string; fileId: string }> },
) {
  if (!(await requireAdmin())) return new Response(null, { status: 403 });
  try {
    const { folderId, fileId } = await params;
    if (!(await findPersonFolder(folderId))) return new Response(null, { status: 404 });
    const thumb = await fetchThumbnail(folderId, fileId);
    if (!thumb) return new Response(null, { status: 404 });
    return new Response(thumb.body, {
      headers: {
        "Content-Type": thumb.type,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[admin/people thumbnail]", err);
    return new Response(null, { status: 500 });
  }
}
