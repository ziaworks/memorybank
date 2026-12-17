import { NextResponse } from "next/server";
import { addedAdmins, addedViewers, builtInAdmins, requireAdmin } from "@/lib/admin";
import { siteOrigin } from "@/lib/emailLink";
import { sendInviteEmail } from "@/lib/invite";
import { findUserRow } from "@/lib/sheet";

/** Emails an invitation to someone who has already been added. */
export async function POST(req: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  try {
    const { email: raw } = (await req.json()) as { email?: string };
    const email = (raw ?? "").trim().toLowerCase();
    const row = email ? await findUserRow(email) : null;
    const builtIn = builtInAdmins().includes(email);
    // Only people who are in MemoryBank can be sent one.
    if ((!row && !builtIn) || row?.Status === "Removed") {
      return NextResponse.json({ error: "Add them as a user first." }, { status: 404 });
    }

    await sendInviteEmail({
      to: email,
      firstName: row?.["First Name"] ?? "",
      role:
        builtIn || (row && addedAdmins([row]).length > 0)
          ? "admin"
          : row && addedViewers([row]).length > 0
            ? "viewer"
            : "user",
      url: `${siteOrigin(req.headers.get("host"))}/login`,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin/invite]", err);
    return NextResponse.json(
      { error: "We could not send the invite. Please try again." },
      { status: 500 },
    );
  }
}
