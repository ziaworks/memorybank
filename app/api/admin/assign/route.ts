import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { AssignError, assignUser } from "@/lib/drive";
import { upsertUserRow } from "@/lib/sheet";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  try {
    const body = (await req.json()) as {
      firstName?: string;
      lastName?: string;
      email?: string;
      storyId?: string;
    };
    const firstName = (body.firstName ?? "").trim();
    const lastName = (body.lastName ?? "").trim();
    const email = (body.email ?? "").trim().toLowerCase();
    const storyId = (body.storyId ?? "").trim();

    if (!firstName || !lastName) {
      return NextResponse.json({ error: "Enter a first and last name." }, { status: 400 });
    }
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    if (!storyId) {
      return NextResponse.json({ error: "Choose a Story folder." }, { status: 400 });
    }

    const result = await assignUser({ email, firstName, lastName }, storyId);

    // The Drive folder is the source of truth; the sheet is a readable record.
    let sheetWarning: string | undefined;
    try {
      await upsertUserRow({
        firstName,
        lastName,
        email,
        story: result.story.name,
        folder: result.folderName,
        status: "Active",
        updatedBy: admin,
      });
    } catch (err) {
      console.error("[admin/assign] sheet update failed", err);
      sheetWarning = "Assigned, but the MemoryBank_User_Database sheet could not be updated.";
    }

    return NextResponse.json({
      ok: true,
      folderName: result.folderName,
      storyName: result.story.name,
      moved: result.moved,
      sheetWarning,
    });
  } catch (err) {
    if (err instanceof AssignError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("[admin/assign]", err);
    return NextResponse.json({ error: "Could not assign this user." }, { status: 500 });
  }
}
