import { NextResponse } from "next/server";
import { createUploadSession } from "@/lib/drive";
import { getUploadTarget } from "@/lib/session";
import { withUploader } from "@/lib/uploaderName";

const MAX_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB per file

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      name?: string;
      mimeType?: string;
      size?: number;
      adminFolderId?: string;
      bankFolderId?: string;
    };
    // Checked first: a target may make a folder, which a bad file shouldn't.
    const name = (body.name ?? "").replace(/[\\/]/g, "_").trim().slice(0, 255);
    const size = Number(body.size);
    if (!name || !Number.isFinite(size) || size <= 0 || size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Invalid file (empty, or larger than 5 GB)" },
        { status: 400 },
      );
    }

    const target = await getUploadTarget(body);
    if (!target.ok) return NextResponse.json({ error: target.error }, { status: target.status });

    const origin = req.headers.get("origin") ?? new URL(req.url).origin;
    const uploadUrl = await createUploadSession({
      folderId: target.folder.id,
      name: withUploader(name, target.uploader),
      mimeType: body.mimeType || "application/octet-stream",
      size,
      origin,
    });
    return NextResponse.json({ uploadUrl, folder: target.folder.name });
  } catch (err) {
    console.error("[drive/session]", err);
    return NextResponse.json({ error: "Could not start upload" }, { status: 500 });
  }
}
