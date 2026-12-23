import "server-only";
import { decode, encode } from "next-auth/jwt";

/**
 * "Sign in with email": we email a link, and opening it proves the person owns
 * the address. That proof matters because folders and admin rights are matched
 * by email. There is no database, so the link carries its own details,
 * encrypted with AUTH_SECRET. It has no time limit, so anyone holding the email
 * can sign in with it. Changing AUTH_SECRET is the only way to cancel links.
 */

// The token format needs an expiry date, so it gets one no one will reach.
const LINK_SECONDS = 100 * 365 * 24 * 60 * 60;

// Differs from the session cookie's salt, so neither can stand in for the other.
const SALT = "memorybank.email-link";

export type EmailIdentity = { email: string; firstName: string; lastName: string };

export function createLinkToken(who: EmailIdentity): Promise<string> {
  return encode({
    token: { ...who, use: "email-link" },
    secret: process.env.AUTH_SECRET!,
    salt: SALT,
    maxAge: LINK_SECONDS,
  });
}

/** The details inside a link, or null if it is forged or damaged. */
export async function readLinkToken(token: unknown): Promise<EmailIdentity | null> {
  if (typeof token !== "string" || !token) return null;
  try {
    const data = await decode({ token, secret: process.env.AUTH_SECRET!, salt: SALT });
    if (data?.use !== "email-link") return null;
    const { email, firstName, lastName } = data as Record<string, unknown>;
    if (typeof email !== "string" || typeof firstName !== "string") return null;
    return { email, firstName, lastName: typeof lastName === "string" ? lastName : "" };
  } catch {
    return null;
  }
}

// Only these hosts may appear in an emailed link, whatever the request claims.
const SITE_HOSTS = ["memorybank.zia.works", "memorybank-rho.vercel.app"];

export function siteOrigin(host: string | null): string {
  if (host && SITE_HOSTS.includes(host)) return `https://${host}`;
  if (process.env.NODE_ENV !== "production" && host?.startsWith("localhost:")) {
    return `http://${host}`;
  }
  return `https://${SITE_HOSTS[0]}`;
}

// A brake on using the form to flood an inbox. It is per server instance, so it
// slows abuse rather than preventing it.
const recent = new Map<string, number[]>();

export function allowSend(email: string, ip: string): boolean {
  const now = Date.now();
  const hits = (key: string, windowMs: number) =>
    (recent.get(key) ?? []).filter((at) => now - at < windowMs);
  const byEmail = hits(`email:${email}`, 60_000);
  const byIp = hits(`ip:${ip}`, 10 * 60_000);
  if (byEmail.length >= 1 || byIp.length >= 5) return false;
  recent.set(`email:${email}`, [...byEmail, now]);
  recent.set(`ip:${ip}`, [...byIp, now]);
  return true;
}

export function sendSignInEmail(to: string, url: string): Promise<void> {
  // Nothing the visitor typed goes into the message, so the form cannot be used
  // to send someone else's text.
  const intro = "Use this link to sign in to MemoryBank.";
  const ignore = "If you did not ask for it, you can ignore this email.";
  const help =
    "If you have any problem signing in please click the link below to let us know and we will call you right back.";
  // The help page is on the same site as the sign-in link, and shows no address.
  const helpUrl = `${new URL(url).origin}/support`;
  return sendEmail({
    to,
    subject: "Your MemoryBank sign-in link",
    text: `${intro}\n\n${url}\n\n${ignore}\n\n${help}\n\nClick here to email support: ${helpUrl}`,
    html: `<p>${intro}</p><p><a href="${url}">Sign in to MemoryBank</a></p><p>${ignore}</p><p>${help}</p><p><a href="${helpUrl}">Click here to email support</a></p>`,
  });
}

type Message = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Where a reply goes, if not to the sender. */
  reply_to?: string;
};

const FROM = () => process.env.EMAIL_FROM || "MemoryBank <signin@mail.zia.works>";

async function resend(path: string, body: unknown): Promise<void> {
  const res = await fetch(`https://api.resend.com${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Resend refused the email (${res.status}): ${await res.text()}`);
}

export function sendEmail(message: Message): Promise<void> {
  return resend("/emails", { ...message, from: FROM(), to: [message.to] });
}

/** Several emails in one call, each sent on its own to its own address. At most 100. */
export function sendEmails(messages: Message[]): Promise<void> {
  if (messages.length === 0) return Promise.resolve();
  return resend(
    "/emails/batch",
    messages.map((m) => ({ ...m, from: FROM(), to: [m.to] })),
  );
}
