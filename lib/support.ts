import "server-only";
import { builtInAdmins } from "@/lib/admin";
import { sendEmail } from "@/lib/emailLink";

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Where help requests go. It is never shown to the person asking: they only see
 * the form. Set SUPPORT_EMAIL to change it; otherwise it is the first built-in admin.
 */
const supportAddress = () => process.env.SUPPORT_EMAIL?.trim() || builtInAdmins()[0];

// A brake on using the form to flood the inbox. It is per server instance, so it
// slows abuse rather than preventing it.
const recent = new Map<string, number[]>();
export function allowSupportRequest(ip: string): boolean {
  const now = Date.now();
  const hits = (key: string, windowMs: number) =>
    (recent.get(key) ?? []).filter((at) => now - at < windowMs);
  const byIp = hits(`ip:${ip}`, 10 * 60_000);
  const all = hits("all", 60 * 60_000);
  if (byIp.length >= 3 || all.length >= 30) return false;
  recent.set(`ip:${ip}`, [...byIp, now]);
  recent.set("all", [...all, now]);
  return true;
}

export type SupportRequest = { name: string; email: string; phone: string; message: string };

/** Emails a help request to support. A reply goes to the person if they gave an address. */
export function sendSupportRequest(req: SupportRequest): Promise<void> {
  const lines = [
    ["Name", req.name],
    ["Email", req.email],
    ["Phone", req.phone],
  ].map(([label, value]) => `${label}: ${value || "(not given)"}`);
  const text = [...lines, "", "What went wrong:", req.message || "(nothing written)"].join("\n");
  const html = [
    ...lines.map((l) => `<p style="margin:0">${escapeHtml(l)}</p>`),
    `<p><strong>What went wrong:</strong></p>`,
    `<p style="white-space:pre-wrap">${escapeHtml(req.message || "(nothing written)")}</p>`,
  ].join("");
  return sendEmail({
    to: supportAddress(),
    subject: "MemoryBank sign-in help request",
    text,
    html,
    ...(EMAIL_RE.test(req.email) ? { reply_to: req.email } : {}),
  });
}
