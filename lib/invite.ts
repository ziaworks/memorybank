import "server-only";
import { sendEmail } from "@/lib/emailLink";

export type Invite = {
  to: string;
  firstName: string;
  isAdmin: boolean;
  /** The sign-in page. */
  url: string;
};

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** What the email an admin sends to someone they have added says. */
export function inviteMessage({ to, firstName, isAdmin, url }: Invite) {
  const hello = firstName ? `Hi ${firstName},` : "Hello,";
  const intro = isAdmin
    ? "You've been invited to MemoryBank, a place to share the photos, videos and files that hold your memories."
    : "Welcome to your MemoryBank!";
  const how = `To get started, open MemoryBank and sign in with this email address: ${to} OR you can sign in with your Gmail address`;
  const button = isAdmin ? "Open MemoryBank" : "Open your MemoryBank";
  // Only admins get a line under the button.
  const after = isAdmin
    ? "You're set up as an admin, so you will be able to see everyone in your project's folders, add and remove users, and download files and releases."
    : "";
  const title = "See What Memories Can Do";

  const paragraph = (text: string) =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.55">${escape(text)}</p>`;

  return {
    to,
    subject: "Welcome to your MemoryBank!",
    text: [hello, intro, how, url, after].filter(Boolean).join("\n\n"),
    html: `<div style="background:#f3ead7;border:10px solid #f15525;padding:32px 24px;font-family:Georgia,'Times New Roman',serif;color:#000000;max-width:520px;margin:0 auto">
<h1 style="margin:0 0 24px;font-size:26px;font-style:italic;color:#f15525;text-align:center">${title}</h1>
${paragraph(hello)}
${paragraph(intro)}
${paragraph(how)}
<p style="margin:24px 0;text-align:center"><a href="${escape(url)}" style="display:inline-block;background:#f15525;border:2px solid #4d4222;border-radius:6px;color:#000000;font-weight:bold;font-size:16px;text-decoration:none;padding:14px 28px">${button}</a></p>
${after ? paragraph(after) : ""}
</div>`,
  };
}

export function sendInviteEmail(invite: Invite): Promise<void> {
  return sendEmail(inviteMessage(invite));
}
