import { requireAdmin } from "@/lib/admin";
import { fetchRelease, findPersonFolder } from "@/lib/drive";
import { fileResponse } from "@/lib/file-response";
import { findUserRow } from "@/lib/sheet";

/** Downloads a person's signed release as a PDF. */
export async function GET(_req: Request, { params }: { params: Promise<{ folderId: string }> }) {
  if (!(await requireAdmin())) return new Response("Not allowed", { status: 403 });
  try {
    const person = await findPersonFolder((await params).folderId);
    const row = person ? await findUserRow(person.email) : null;
    const file = await fetchRelease(row?.["Release Link"] ?? "");
    if (!file) return new Response("That release can't be downloaded.", { status: 404 });
    return fileResponse(file, true);
  } catch (err) {
    console.error("[admin/people release]", err);
    return new Response("Could not download that release.", { status: 500 });
  }
}
