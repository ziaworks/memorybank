import { NextResponse } from "next/server";
import { builtInAdmins, clearAdminCache, requireAdmin } from "@/lib/admin";
import { listAssignments } from "@/lib/drive";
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
    if (email === admin) {
      return NextResponse.json(
        { error: "You can't remove your own admin access." },
        { status: 400 },
      );
    }
    if (builtInAdmins().includes(email)) {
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

    await upsertUserRow({
      email,
      firstName: row?.["First Name"] || assigned?.firstName || "",
      lastName: row?.["Last Name"] || assigned?.lastName || "",
      role: "User",
      updatedBy: admin,
    });
    clearAdminCache();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin/role]", err);
    return NextResponse.json({ error: "Could not change admin access." }, { status: 500 });
  }
}
