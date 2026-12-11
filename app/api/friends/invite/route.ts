import { NextResponse } from "next/server";
import { listInvitees } from "@/lib/drive";
import { siteOrigin } from "@/lib/emailLink";
import { getInviter } from "@/lib/friends";
import { sendInviteEmail } from "@/lib/invite";

/** Sends the invitation again, only to someone this user invited. */
export async function POST(req: Request) {
  try {
    const inviter = await getInviter();
    if (!inviter) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

    const body = (await req.json().catch(() => ({}))) as { email?: string };
    const email = String(body.email ?? "").trim().toLowerCase();
    const friend = (await listInvitees(inviter.email)).find(
      (p) => p.email.toLowerCase() === email,
    );
    if (!friend) return NextResponse.json({ error: "Invite them first." }, { status: 404 });

    await sendInviteEmail({
      to: email,
      firstName: friend.firstName,
      isAdmin: false,
      url: `${siteOrigin(req.headers.get("host"))}/login`,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[friends/invite]", err);
    return NextResponse.json(
      { error: "We could not send the invite. Please try again." },
      { status: 500 },
    );
  }
}
