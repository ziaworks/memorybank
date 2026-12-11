import { NextResponse } from "next/server";
import { builtInAdmins, clearAdminCache, requireAdmin } from "@/lib/admin";
import { assignUser, ensureAdminProject, listAssignments } from "@/lib/drive";
import { findUserRow, upsertUserRow } from "@/lib/sheet";

/** Gives or takes away admin access for someone already in MemoryBank. */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  try {
    const body = (await req.json()) as { email?: string; role?: string };
    const email = (body.email ?? "").trim().toLowerCase();
    const role = body.role === "admin" ? "Admin" : body.role === "user" ? "User" : null;
    if (!email || !role) {
      return NextResponse.json({ error: "Missing email or role." }, { status: 400 });
    }
    if (role === "User" && email === admin) {
      return NextResponse.json(
        { error: "You can't remove your own admin access." },
        { status: 400 },
      );
    }
    if (role === "User" && builtInAdmins().includes(email)) {
      return NextResponse.json(
        { error: "That admin is built in and can't be removed here." },
        { status: 400 },
      );
    }

    const row = await findUserRow(email);
    const assigned = (await listAssignments()).find((a) => a.email.toLowerCase() === email);
    if (!row && !assigned) {
      return NextResponse.json({ error: "That person was not found." }, { status: 404 });
    }

    const who = {
      email,
      firstName: row?.["First Name"] || assigned?.firstName || "",
      lastName: row?.["Last Name"] || assigned?.lastName || "",
    };
    // A new admin gets a project folder. Someone already in a Story stays there.
    let placed: Awaited<ReturnType<typeof assignUser>> | null = null;
    if (role === "Admin") {
      const project = await ensureAdminProject(who);
      if (!assigned) placed = await assignUser(who, project.id, project);
    }

    await upsertUserRow({
      ...who,
      story: placed?.story.name,
      folder: placed?.folderName,
      status: placed || row?.Status === "Removed" ? "Active" : undefined,
      role,
      updatedBy: admin,
    });
    clearAdminCache();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin/role]", err);
    return NextResponse.json({ error: "Could not change admin access." }, { status: 500 });
  }
}
