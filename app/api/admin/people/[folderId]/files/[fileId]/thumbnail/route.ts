import { canSeeFiles, requireAdmin } from "@/lib/admin";
import { fetchThumbnail, findPersonFolder } from "@/lib/drive";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ folderId: string; fileId: string }> },
) {
  const admin = await requireAdmin();
  if (!admin) return new Response(null, { status: 403 });
  try {
    const { folderId, fileId } = await params;
    const person = await findPersonFolder(folderId);
    if (!person) return new Response(null, { status: 404 });
    if (!(await canSeeFiles(admin, person.email))) return new Response(null, { status: 403 });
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
    console.error("[admin/people thumbnail]", err);
    return new Response(null, { status: 500 });
  }
}
