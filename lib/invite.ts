import "server-only";
import { sendEmail } from "@/lib/emailLink";

export type Invite = {
  to: string;
  firstName: string;
  role: "admin" | "viewer" | "user";
  /** The sign-in page. */
  url: string;
};

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** What the email an admin sends to someone they have added says. */
export function inviteMessage({ to, firstName, role, url }: Invite) {
  const hello = firstName ? `Hi ${firstName},` : "Hello,";
  const staff = role !== "user";
  const intro = staff
    ? "You've been invited to MemoryBank, a place to share the photos, videos and files that hold your memories."
    : "Welcome to your MemoryBank!";
  const how = "To get started, click the button below to open MemoryBank and sign in with your email address.";
  const button = staff ? "Open MemoryBank" : "Open your MemoryBank";
  // Admins and viewers get a line under the button, saying what they can do.
  const after = {
    admin:
      "You're set up as an admin, so you will be able to see everyone in your project's folders, add and remove users, and download files and releases.",
    viewer:
      "You're set up as a viewer, so you will be able to see everyone in your project's folders and view and download their files. You can also create a MemoryBank of your own, but you won't be able to change anyone else's.",
    user: "",
  }[role];
  const title = "See What Memories Can Do";

  const paragraph = (text: string) =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.55">${escape(text)}</p>`;

  return {
    to,
    subject: role === "viewer" ? "Welcome to MemoryBank!" : "Welcome to your MemoryBank!",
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
