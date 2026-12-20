import { sameEmail } from "@/lib/email";
import { NextResponse } from "next/server";
import { isBuiltInAdmin, clearAdminCache, requireAdmin } from "@/lib/admin";
import { unshareDocs } from "@/lib/docs";
import { assignUser, ensurePersonStory, listAssignments, listStories } from "@/lib/drive";
import { findUserRow, upsertUserRow } from "@/lib/sheet";

/**
 * Takes away someone's admin access. There is no way to give it here: admins
 * are only made by adding them as new users.
 */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  try {
    const body = (await req.json()) as { email?: string };
    const email = (body.email ?? "").trim().toLowerCase();
    if (!email) return NextResponse.json({ error: "Missing email." }, { status: 400 });
    if (sameEmail(email, admin)) {
      return NextResponse.json(
        { error: "You can't remove your own admin access." },
        { status: 400 },
      );
    }
    if (isBuiltInAdmin(email)) {
      return NextResponse.json(
        { error: "That admin is built in and can't be removed here." },
        { status: 400 },
      );
    }

    const row = await findUserRow(email);
    const stories = await listStories();
    const assigned = (await listAssignments(stories)).find((a) => sameEmail(a.email, email));
    if (!row && !assigned) {
      return NextResponse.json({ error: "That person was not found." }, { status: 404 });
    }

    const who = {
      email,
      firstName: row?.["First Name"] || assigned?.firstName || "",
      lastName: row?.["Last Name"] || assigned?.lastName || "",
    };
    // A user can't stay in the Admin Folder: they get a MemoryBank on the home page.
    let moved: Awaited<ReturnType<typeof assignUser>> | undefined;
    if (assigned && stories.some((s) => s.id === assigned.storyId && s.adminProject)) {
      const own = await ensurePersonStory(who);
      moved = await assignUser(who, own.id, own);
    }

    await upsertUserRow({
      ...who,
      story: moved?.story.name,
      folder: moved?.folderName,
      role: "User",
      updatedBy: admin,
    });
    clearAdminCache();

    const docsNote = await unshareDocs(email).then(
      (still) =>
        still
          ? "They can still open Shared Documents, because the main MemoryBank folder is shared with them in Google Drive."
          : undefined,
      (err) => {
        console.error("[admin/role] could not stop sharing documents", err);
        return "Their access to Shared Documents could not be removed. Remove it in Google Drive.";
      },
    );
    return NextResponse.json({ ok: true, docsNote });
  } catch (err) {
    console.error("[admin/role]", err);
    return NextResponse.json({ error: "Could not change admin access." }, { status: 500 });
  }
}
