import { requireAdmin } from "@/lib/admin";
import { fetchThumbnail, findBank } from "@/lib/drive";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ folderId: string; fileId: string }> },
) {
  if (!(await requireAdmin())) return new Response(null, { status: 403 });
  try {
    const { folderId, fileId } = await params;
    if (!(await findBank(folderId))) return new Response(null, { status: 404 });
    const thumb = await fetchThumbnail(folderId, fileId, {
      withAdminUploads: true,
      large: new URL(req.url).searchParams.has("large"),
    });
    if (!thumb) return new Response(null, { status: 404 });
    return new Response(thumb.body, {
      headers: {
        "Content-Type": thumb.type,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[admin/banks thumbnail]", err);
    return new Response(null, { status: 500 });
  }
}
