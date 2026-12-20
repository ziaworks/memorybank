/**
 * Gmail ignores dots and anything after a "+" in the part before the @, and
 * treats googlemail.com as gmail.com. So jane.doe@gmail.com and
 * janedoe@gmail.com are one mailbox, and so one person. Other providers
 * are left alone, since not all of them work that way.
 */
export function canonicalEmail(raw: unknown): string {
  const email = String(raw ?? "").trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at < 1) return email;
  const domain = email.slice(at + 1);
  if (domain !== "gmail.com" && domain !== "googlemail.com") return email;
  return `${email.slice(0, at).split("+")[0].replace(/\./g, "")}@gmail.com`;
}

/** Whether two addresses reach the same mailbox. */
export const sameEmail = (a: unknown, b: unknown): boolean =>
  canonicalEmail(a) === canonicalEmail(b);

/** Whether Gmail's spelling rules apply, so a differently spelled twin may exist. */
export const isGmailAddress = (email: string): boolean => /@(gmail|googlemail)\.com$/i.test(email.trim());
