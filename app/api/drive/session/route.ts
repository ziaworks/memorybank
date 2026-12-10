import { NextResponse } from "next/server";
import { createUploadSession } from "@/lib/drive";
import { getUserContext } from "@/lib/session";

const MAX_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB per file

export async function POST(req: Request) {
  try {
    const ctx = await getUserContext();
    if (ctx.status === "signed_out")
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    if (ctx.status === "needs_signup")
      return NextResponse.json({ error: "Finish signing up first" }, { status: 403 });
    if (ctx.status === "not_assigned")
      return NextResponse.json({ error: "Your account has not been set up yet" }, { status: 403 });

    const body = (await req.json()) as {
      name?: string;
      mimeType?: string;
      size?: number;
    };
    const name = (body.name ?? "").replace(/[\\/]/g, "_").trim().slice(0, 255);
    const size = Number(body.size);
    if (!name || !Number.isFinite(size) || size <= 0 || size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Invalid file (empty, or larger than 5 GB)" },
        { status: 400 },
      );
    }

    const origin = req.headers.get("origin") ?? new URL(req.url).origin;
    const uploadUrl = await createUploadSession({
      folderId: ctx.folder.id,
      name,
      mimeType: body.mimeType || "application/octet-stream",
      size,
      origin,
    });
    return NextResponse.json({ uploadUrl, folder: ctx.folder.name });
  } catch (err) {
    console.error("[drive/session]", err);
    return NextResponse.json({ error: "Could not start upload" }, { status: 500 });
  }
}
