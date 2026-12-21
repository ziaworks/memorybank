import { NextResponse } from "next/server";
import { siteOrigin } from "@/lib/emailLink";
import { sendUploadDigest } from "@/lib/uploadAlert";

// Vercel runs this every hour (see vercel.json).
export const dynamic = "force-dynamic";

/**
 * Sends the hourly upload summary to the admins. Vercel proves the call is its
 * own with CRON_SECRET when one is set. Without one, only Vercel's cron agent is
 * let in. Either way the worst a stranger could do is bring the next email
 * forward, since every file is mentioned once and the reply gives only counts.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const allowed = secret
    ? req.headers.get("authorization") === `Bearer ${secret}`
    : (req.headers.get("user-agent") ?? "").startsWith("vercel-cron/");
  if (!allowed) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  try {
    const result = await sendUploadDigest(siteOrigin(req.headers.get("host")));
    return NextResponse.json(result);
  } catch (err) {
    console.error("[cron/upload-digest]", err);
    return NextResponse.json({ error: "Could not send the summary" }, { status: 500 });
  }
}
