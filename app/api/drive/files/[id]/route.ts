import { NextResponse } from "next/server";
import { trashUserFile } from "@/lib/drive";
import { getUserContext } from "@/lib/session";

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
      return NextResponse.json({ error: "That file is not in your folder" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[drive/files delete]", err);
    return NextResponse.json({ error: "Could not delete that file" }, { status: 500 });
  }
}
