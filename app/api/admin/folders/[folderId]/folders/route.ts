import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { createSharedFolder, findSharedFolder, FolderError } from "@/lib/drive";

/** Admin action: make a folder in the shared workspace. */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ folderId: string }> },
) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  try {
    const { folderId } = await params;
    if (!(await findSharedFolder(folderId))) {
      return NextResponse.json({ error: "That folder was not found." }, { status: 404 });
    }
    const body = (await req.json().catch(() => ({}))) as { name?: unknown };
    const id = await createSharedFolder(folderId, String(body.name ?? ""));
    return NextResponse.json({ ok: true, folderId: id });
  } catch (err) {
    if (err instanceof FolderError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("[admin/folders new]", err);
    return NextResponse.json({ error: "Could not make that folder." }, { status: 500 });
  }
}
