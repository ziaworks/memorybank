import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { createSharedDoc, isNewDocType } from "@/lib/docs";

/** A new Google Doc, spreadsheet or presentation in Shared Documents. */
export async function POST(req: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  try {
    const body = (await req.json().catch(() => ({}))) as { type?: unknown; name?: string };
    const name = (body.name ?? "").replace(/\s+/g, " ").trim().slice(0, 150);
    if (!name || !isNewDocType(body.type)) {
      return NextResponse.json({ error: "Give the document a name." }, { status: 400 });
    }
    return NextResponse.json({ url: await createSharedDoc(body.type, name) });
  } catch (err) {
    console.error("[admin/documents]", err);
    return NextResponse.json({ error: "Could not make that document." }, { status: 500 });
  }
}
