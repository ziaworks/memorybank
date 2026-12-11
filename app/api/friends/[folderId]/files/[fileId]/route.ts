import { fetchFileContent } from "@/lib/drive";
import { fileResponse } from "@/lib/file-response";
import { findVisibleFriend } from "@/lib/friends";

export const maxDuration = 300;

/** A file of someone you invited, to view or (?download=1) save. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ folderId: string; fileId: string }> },
) {
  try {
    const { folderId, fileId } = await params;
    if (!(await findVisibleFriend(folderId))) return new Response("Not allowed", { status: 403 });
    const file = await fetchFileContent(folderId, fileId, req.headers.get("range"));
    if (!file) return new Response("That file can't be opened here.", { status: 404 });

    return fileResponse(file, new URL(req.url).searchParams.has("download"));
  } catch (err) {
    console.error("[friends file]", err);
    return new Response("Could not open that file.", { status: 500 });
  }
}
