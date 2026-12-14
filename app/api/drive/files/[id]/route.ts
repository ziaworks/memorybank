import { NextResponse } from "next/server";
import { fetchFileContent, trashUserFile } from "@/lib/drive";
import { fileResponse } from "@/lib/file-response";
import { getUserContext } from "@/lib/session";

export const maxDuration = 300;

/** One of the signed-in person's own files, to save or (?view=1) look at. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await getUserContext();
    if (ctx.status === "signed_out") return new Response("Not signed in", { status: 401 });
    if (ctx.status !== "ok") return new Response("Not allowed", { status: 403 });
    const { id } = await params;
    // Only a file from their own MemoryBank comes back.
    const file = await fetchFileContent(ctx.folder.id, id, req.headers.get("range"), {
      withAdminUploads: true,
    });
    if (!file) return new Response("That file can't be downloaded.", { status: 404 });
    return fileResponse(file, !new URL(req.url).searchParams.has("view"));
  } catch (err) {
    console.error("[drive/files download]", err);
    return new Response("Could not download that file.", { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await getUserContext();
    if (ctx.status === "signed_out")
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    if (ctx.status === "needs_signup")
      return NextResponse.json({ error: "Finish signing up first" }, { status: 403 });
    if (ctx.status === "not_assigned")
      return NextResponse.json({ error: "Your account has not been set up yet" }, { status: 403 });
    const { id } = await params;
    if (!(await trashUserFile(ctx.folder.id, id)))
      return NextResponse.json({ error: "That file is not in your MemoryBank" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[drive/files delete]", err);
    return NextResponse.json({ error: "Could not delete that file" }, { status: 500 });
  }
}
