import { NextResponse } from "next/server";
import { listAdminUploads, listUserFiles } from "@/lib/drive";
import { getUserContext } from "@/lib/session";

export async function GET() {
  try {
    const ctx = await getUserContext();
    if (ctx.status === "signed_out")
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    if (ctx.status === "needs_signup")
      return NextResponse.json({ error: "Finish signing up first" }, { status: 403 });
    if (ctx.status === "not_assigned")
      return NextResponse.json({ error: "Your account has not been set up yet" }, { status: 403 });
    const [files, adminUploads] = await Promise.all([
      listUserFiles(ctx.folder.id),
      listAdminUploads(ctx.folder.id),
    ]);
    return NextResponse.json({ folder: ctx.folder.name, files, adminUploads });
  } catch (err) {
    console.error("[drive/list]", err);
    return NextResponse.json({ error: "Could not load files" }, { status: 500 });
  }
}
