import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { listAssignments, removeAccess } from "@/lib/drive";
import { upsertUserRow } from "@/lib/sheet";

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  try {
    const { email: rawEmail } = (await req.json()) as { email?: string };
    const email = (rawEmail ?? "").trim().toLowerCase();
    if (!email) return NextResponse.json({ error: "Missing email." }, { status: 400 });

    // Read the current details first so the sheet row can be marked Removed.
    const current = (await listAssignments()).find((a) => a.email.toLowerCase() === email);
    const removed = await removeAccess(email);
    if (!removed) return NextResponse.json({ error: "That user is not assigned." }, { status: 404 });

    let sheetWarning: string | undefined;
    try {
      await upsertUserRow({
        firstName: current?.firstName ?? "",
        lastName: current?.lastName ?? "",
        email,
        story: current?.storyName ?? "",
        folder: current?.folderName ?? "",
        status: "Removed",
        updatedBy: admin,
      });
    } catch (err) {
      console.error("[admin/remove] sheet update failed", err);
      sheetWarning = "Access removed, but the sheet could not be updated.";
    }
    return NextResponse.json({ ok: true, sheetWarning });
  } catch (err) {
    console.error("[admin/remove]", err);
    return NextResponse.json({ error: "Could not remove access." }, { status: 500 });
  }
}
