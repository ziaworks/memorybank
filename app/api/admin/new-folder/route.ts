import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { addRootFolder, findPersonFolder, FolderError } from "@/lib/drive";

/** Makes another root folder for a person, next to the one they are in. */
export async function POST(req: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  try {
    const { folderId, name } = (await req.json()) as { folderId?: string; name?: unknown };
    const person = await findPersonFolder(folderId ?? "", { fresh: true });
    if (!person) return NextResponse.json({ error: "That person was not found." }, { status: 404 });
    const story = await addRootFolder(person, String(name ?? ""));
    return NextResponse.json({ ok: true, storyName: story.name });
  } catch (err) {
    if (err instanceof FolderError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("[admin/new-folder]", err);
    return NextResponse.json({ error: "Could not make the new folder." }, { status: 500 });
  }
}
