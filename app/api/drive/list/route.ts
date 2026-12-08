import { NextResponse } from "next/server";
import { listUserFiles } from "@/lib/drive";
import { requireUserFolder } from "@/lib/session";

export async function GET() {
  try {
    const ctx = await requireUserFolder();
    if (!ctx) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    const files = await listUserFiles(ctx.folder.id);
    return NextResponse.json({ folder: ctx.folder.name, files });
  } catch (err) {
    console.error("[drive/list]", err);
    return NextResponse.json({ error: "Could not load files" }, { status: 500 });
  }
}
