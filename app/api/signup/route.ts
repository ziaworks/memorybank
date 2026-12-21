import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isAdminEmail, isViewerEmail } from "@/lib/admin";
import { findUserRow } from "@/lib/sheet";
import { completeSignup, ensureOwnMemoryBank, hasSigned } from "@/lib/signup";

/** Digits with the usual punctuation, e.g. "+1 (505) 555-0123". */
function isPhone(value: string): boolean {
  const digits = value.replace(/\D/g, "").length;
  return /^\+?[\d\s().-]+$/.test(value) && digits >= 7 && digits <= 15;
}

export async function POST(req: Request) {
  const session = await auth();
  // The email always comes from the sign-in, never from the form.
  const email = session?.user?.email?.toLowerCase();
  if (!email) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  try {
    const body = (await req.json()) as {
      firstName?: string;
      lastName?: string;
      phone?: string;
      agreed?: boolean;
    };
    const clean = (value: unknown) =>
      String(value ?? "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 50);
    const typedFirst = clean(body.firstName);
    const typedLast = clean(body.lastName);
    const phone = clean(body.phone);

    if (!typedFirst || !typedLast) {
      return NextResponse.json({ error: "Enter your first and last name." }, { status: 400 });
    }
    if (!isPhone(phone)) {
      return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
    }
    if (body.agreed !== true) {
      return NextResponse.json({ error: "Tick the box to agree to the release." }, { status: 400 });
    }

    // The email decides who they are. If they are already on file, the name on file
    // is kept, whatever name they typed; the release records both.
    const row = await findUserRow(email).catch(() => null);
    const firstName = row?.["First Name"] || typedFirst;
    const lastName = row?.["Last Name"] || typedLast;
    const typed = `${typedFirst} ${typedLast}`;
    const signedAs = typed.toLowerCase() === `${firstName} ${lastName}`.toLowerCase() ? undefined : typed;

    // An admin's or viewer's MemoryBank is made as they sign, so the release is filed in it.
    const role = (await isAdminEmail(email))
      ? "Admin"
      : (await isViewerEmail(email))
        ? "Viewer"
        : null;
    const own = role ? await ensureOwnMemoryBank({ email, firstName, lastName }, role) : undefined;
    if (!(await hasSigned(email))) {
      await completeSignup({ email, firstName, lastName, phone, signedAs }, own);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[signup]", err);
    return NextResponse.json(
      { error: "We could not save your sign-up. Please try again." },
      { status: 500 },
    );
  }
}
