import { canSeeFiles, requireStaff } from "@/lib/admin";
import { fetchFileContent, findPersonFolder } from "@/lib/drive";
import { fileResponse } from "@/lib/file-response";

export const maxDuration = 300;

/** One of a person's files, for an admin to view or (?download=1) save. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ folderId: string; fileId: string }> },
) {
  const staff = await requireStaff();
  if (!staff) return new Response("Not allowed", { status: 403 });
  try {
    const { folderId, fileId } = await params;
    const person = await findPersonFolder(folderId);
    if (!person) return new Response("Not found", { status: 404 });
    if (!(await canSeeFiles(staff.email, person.email))) {
      return new Response("This MemoryBank is private.", { status: 403 });
    }
    // Range requests let videos start playing and skip around.
    const file = await fetchFileContent(folderId, fileId, req.headers.get("range"), {
      withAdminUploads: true,
    });
    if (!file) return new Response("That file can't be opened here.", { status: 404 });

    return fileResponse(file, new URL(req.url).searchParams.has("download"));
  } catch (err) {
    console.error("[admin/people file]", err);
    return new Response("Could not open that file.", { status: 500 });
  }
}
