import { NextResponse } from "next/server";
import { requireAdmin, requireStaff } from "@/lib/admin";
import { fetchFileContent, findSharedFolder, trashUserFile } from "@/lib/drive";
import { fileResponse } from "@/lib/file-response";
import { findSpreadsheetId } from "@/lib/sheet";

export const maxDuration = 300;

/** A file in a shared admin folder, for any admin to view or (?download=1) save. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ folderId: string; fileId: string }> },
) {
  if (!(await requireStaff())) return new Response("Not allowed", { status: 403 });
  try {
    const { folderId, fileId } = await params;
    if (!(await findSharedFolder(folderId))) return new Response("Not found", { status: 404 });
    // Only files directly in the folder, never ones in a MemoryBank inside it.
    const file = await fetchFileContent(folderId, fileId, req.headers.get("range"));
    if (!file) return new Response("That file can't be opened here.", { status: 404 });

    return fileResponse(file, new URL(req.url).searchParams.has("download"));
  } catch (err) {
    console.error("[admin/folders file]", err);
    return new Response("Could not open that file.", { status: 500 });
  }
}

/** Moves a file in a shared folder to the Drive trash, where it can be got back. */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ folderId: string; fileId: string }> },
) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  try {
    const { folderId, fileId } = await params;
    if (fileId === (await findSpreadsheetId())) {
      return NextResponse.json(
        { error: "MemoryBank runs on this file, so it can’t be deleted." },
        { status: 400 },
      );
    }
    // Only a file directly in a shared folder, never a folder or anything in a MemoryBank.
    if (!(await findSharedFolder(folderId)) || !(await trashUserFile(folderId, fileId))) {
      return NextResponse.json({ error: "That file is not in this folder" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin/folders delete]", err);
    return NextResponse.json({ error: "Could not delete that file" }, { status: 500 });
  }
}
