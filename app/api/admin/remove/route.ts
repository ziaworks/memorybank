import { sameEmail } from "@/lib/email";
import { NextResponse } from "next/server";
import { isBuiltInAdmin, clearAdminCache, requireAdmin } from "@/lib/admin";
import { unshareDocs } from "@/lib/docs";
import { listAssignments, removeAccess } from "@/lib/drive";
import { findUserRow, upsertUserRow } from "@/lib/sheet";

/**
 * Takes away a person's folder access and any admin access. Nothing in Drive is
 * ever deleted: their folder, files and signed release stay where they are.
 */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  try {
    const { email: rawEmail } = (await req.json()) as { email?: string };
    const email = (rawEmail ?? "").trim().toLowerCase();
    if (!email) return NextResponse.json({ error: "Missing email." }, { status: 400 });
    if (sameEmail(email, admin)) {
      return NextResponse.json({ error: "You can't remove your own access." }, { status: 400 });
    }
    if (isBuiltInAdmin(email)) {
      return NextResponse.json(
        { error: "That admin is built in and can't be removed here." },
        { status: 400 },
      );
    }

    // Read the current details first so the sheet row can be marked Removed.
    const current = (await listAssignments()).find((a) => sameEmail(a.email, email));
    const row = await findUserRow(email);
    const removed = await removeAccess(email);
    if (!removed && !row) {
      return NextResponse.json({ error: "That person was not found." }, { status: 404 });
    }

    let sheetWarning: string | undefined;
    try {
      await upsertUserRow({
        firstName: row?.["First Name"] || current?.firstName || "",
        lastName: row?.["Last Name"] || current?.lastName || "",
        email,
        story: current?.storyName,
        folder: current?.folderName,
        status: "Removed",
        role: "User",
        updatedBy: admin,
      });
    } catch (err) {
      console.error("[admin/remove] sheet update failed", err);
      sheetWarning = "Access removed, but the sheet could not be updated.";
    }
    clearAdminCache();

    const docsNote = await unshareDocs(email).then(
      (still) =>
        still
          ? "The main MemoryBank folder is still shared with them in Google Drive. Remove that there."
          : undefined,
      (err) => {
        console.error("[admin/remove] could not stop sharing documents", err);
        return "Their access to Shared Documents could not be removed. Remove it in Google Drive.";
      },
    );
    return NextResponse.json({ ok: true, sheetWarning, docsNote });
  } catch (err) {
    console.error("[admin/remove]", err);
    return NextResponse.json({ error: "Could not remove access." }, { status: 500 });
  }
}
