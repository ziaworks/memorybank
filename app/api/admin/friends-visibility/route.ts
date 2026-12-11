import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { findPersonFolder, setFriendsHidden } from "@/lib/drive";

/** An admin shows or hides someone's Friends and Family list from them. */
export async function POST(req: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  try {
    const body = (await req.json().catch(() => ({}))) as { folderId?: string; visible?: boolean };
    if (typeof body.visible !== "boolean") {
      return NextResponse.json({ error: "Missing setting." }, { status: 400 });
    }
    const person = await findPersonFolder(String(body.folderId ?? ""), { fresh: true });
    if (!person) return NextResponse.json({ error: "That person was not found." }, { status: 404 });
    await setFriendsHidden(person.folderId, !body.visible);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin/friends-visibility]", err);
    return NextResponse.json({ error: "Could not change that setting." }, { status: 500 });
  }
}
