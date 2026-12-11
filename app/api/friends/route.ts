import { NextResponse } from "next/server";
import { siteOrigin } from "@/lib/emailLink";
import { getInviter, InviteError, inviteFriend } from "@/lib/friends";
import { sendInviteEmail } from "@/lib/invite";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Names go into the invitation email, so nothing that reads as a link.
const NOT_A_NAME = /[<>@/\\:]|www\.|\w\.(com|net|org|io|co|ru|xyz)\b/i;

/** A user invites a friend or family member into their own Story. */
export async function POST(req: Request) {
  try {
    const inviter = await getInviter({ fresh: true });
    if (!inviter) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

    const body = (await req.json().catch(() => ({}))) as {
      firstName?: string;
      lastName?: string;
      email?: string;
    };
    const firstName = String(body.firstName ?? "").trim().slice(0, 50);
    const lastName = String(body.lastName ?? "").trim().slice(0, 50);
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!firstName || !lastName) {
      return NextResponse.json({ error: "Enter a first and last name." }, { status: 400 });
    }
    if (NOT_A_NAME.test(firstName) || NOT_A_NAME.test(lastName)) {
      return NextResponse.json({ error: "Enter just their name." }, { status: 400 });
    }
    if (!EMAIL_RE.test(email) || email.length > 100) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }

    const { folderId } = await inviteFriend(inviter, { firstName, lastName, email });
    let emailed = true;
    try {
      await sendInviteEmail({
        to: email,
        firstName,
        isAdmin: false,
        url: `${siteOrigin(req.headers.get("host"))}/login`,
      });
    } catch (err) {
      console.error("[friends] could not send the invite", err);
      emailed = false;
    }
    return NextResponse.json({ ok: true, folderId, emailed });
  } catch (err) {
    if (err instanceof InviteError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("[friends]", err);
    return NextResponse.json({ error: "We could not add them. Please try again." }, { status: 500 });
  }
}
