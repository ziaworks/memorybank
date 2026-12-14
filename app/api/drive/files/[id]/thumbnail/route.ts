import { fetchThumbnail } from "@/lib/drive";
import { getUserContext } from "@/lib/session";

/** Drive's thumbnails are private, so they are passed through for their owner. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await getUserContext();
    if (ctx.status !== "ok") return new Response(null, { status: 401 });
    const { id } = await params;
    const thumb = await fetchThumbnail(ctx.folder.id, id, {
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
    console.error("[drive/files thumbnail]", err);
    return new Response(null, { status: 500 });
  }
}
