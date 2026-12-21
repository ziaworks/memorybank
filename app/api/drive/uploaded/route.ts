import { NextResponse } from "next/server";
import { getUploadTarget } from "@/lib/session";
import { announceUploads } from "@/lib/uploadAlert";

// The most ids one report may carry.
const MOST_IDS = 200;

/**
 * The browser says which files it has finished uploading. They are noted for
 * the hourly email to the admins; nothing is sent now. The same checks as an
 * upload apply, so only someone allowed to upload to that place can add to it.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      ids?: unknown;
      adminFolderId?: string;
      bankFolderId?: string;
    };
    const target = await getUploadTarget(body);
    if (!target.ok) return NextResponse.json({ error: target.error }, { status: target.status });

    const ids = Array.isArray(body.ids)
      ? body.ids.filter((id): id is string => typeof id === "string" && /^[\w-]{10,100}$/.test(id))
      : [];
    const queued = await announceUploads({
      ids: [...new Set(ids)].slice(0, MOST_IDS),
      target,
      into: body,
    });
    return NextResponse.json({ queued });
  } catch (err) {
    console.error("[drive/uploaded]", err);
    return NextResponse.json({ error: "Could not send the alert" }, { status: 500 });
  }
}
