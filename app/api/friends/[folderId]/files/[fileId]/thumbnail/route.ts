import { fetchThumbnail } from "@/lib/drive";
import { findVisibleFriend } from "@/lib/friends";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ folderId: string; fileId: string }> },
) {
  try {
    const { folderId, fileId } = await params;
    if (!(await findVisibleFriend(folderId))) return new Response(null, { status: 403 });
    const thumb = await fetchThumbnail(folderId, fileId, {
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
    console.error("[friends thumbnail]", err);
    return new Response(null, { status: 500 });
  }
}
