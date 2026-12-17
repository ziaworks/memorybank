import { canSeeFiles, requireStaff } from "@/lib/admin";
import { fetchThumbnail, findPersonFolder } from "@/lib/drive";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ folderId: string; fileId: string }> },
) {
  const staff = await requireStaff();
  if (!staff) return new Response(null, { status: 403 });
  try {
    const { folderId, fileId } = await params;
    const person = await findPersonFolder(folderId);
    if (!person) return new Response(null, { status: 404 });
    if (!(await canSeeFiles(staff.email, person.email))) return new Response(null, { status: 403 });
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
