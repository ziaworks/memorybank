import "server-only";
import { canSeeFiles, isAdminEmail, isBuiltInAdmin, isViewerEmail } from "@/lib/admin";
import { canonicalEmail, sameEmail } from "@/lib/email";
import {
  assignUser,
  findPersonFolder,
  findUserFolder,
  listInvitees,
  listUserFiles,
  type Assignment,
  type UserIdentity,
} from "@/lib/drive";
import { getUserContext } from "@/lib/session";
import { findUserRow, listUserRows, upsertUserRow } from "@/lib/sheet";

/**
 * Friends and family: a user invites people into their own Story. Who invited
 * whom is kept on the invited person's Drive folder. The inviter can see their
 * status and files unless an admin has hidden the list from them.
 */

// A ceiling, so one account can't be used to send invitations without end.
const MAX_INVITES = 50;

export class InviteError extends Error {}

export type Friend = {
  folderId: string;
  email: string;
  name: string;
  /** They have signed up, not only been invited. */
  joined: boolean;
  fileCount: number;
};

export type Family = {
  ownerName: string;
  /** Null when an admin has hidden the list. */
  friends: Friend[] | null;
  /** The first name of whoever invited them and can see their files, if anyone. */
  seenBy: string | null;
};

/** The signed-in person's MemoryBank, if they are a user (not an admin) who has one. */
export async function getInviter(opts: { fresh?: boolean } = {}): Promise<Assignment | null> {
  const ctx = await getUserContext();
  if (ctx.status !== "ok" || (await isAdminEmail(ctx.email)) || (await isViewerEmail(ctx.email))) {
    return null;
  }
  return findPersonFolder(ctx.folder.id, opts);
}

/** The people `inviter` invited, with how far along each one is. */
async function listFriends(inviter: Assignment): Promise<Friend[]> {
  const me = inviter.email.toLowerCase();
  const [invitees, rows] = await Promise.all([listInvitees(me), listUserRows()]);
  const rowOf = new Map(rows.map((r) => [canonicalEmail(r.Email), r]));
  const friends = await Promise.all(
    invitees.map(async (p): Promise<Friend | null> => {
      // Someone since made an admin has a private MemoryBank.
      if (!(await canSeeFiles(me, p.email))) return null;
      return {
        folderId: p.folderId,
        email: p.email,
        name: `${p.firstName} ${p.lastName}`.trim() || p.folderName,
        joined: Boolean(rowOf.get(canonicalEmail(p.email))?.["Release Link"]),
        fileCount: (await listUserFiles(p.folderId)).length,
      };
    }),
  );
  return friends.filter((f) => f !== null).sort((a, b) => a.name.localeCompare(b.name));
}

async function whoCanSee(person: Assignment): Promise<string | null> {
  if (!person.invitedBy) return null;
  const folder = await findUserFolder(person.invitedBy);
  const inviter = folder ? await findPersonFolder(folder.id, { fresh: true }) : null;
  return inviter && !inviter.friendsHidden ? inviter.firstName || inviter.email : null;
}

/** What the friends and family part of someone's own page needs. */
export async function familyOf(folderId: string): Promise<Family | null> {
  const me = await findPersonFolder(folderId, { fresh: true });
  if (!me) return null;
  const [friends, seenBy] = await Promise.all([
    me.friendsHidden ? null : listFriends(me),
    whoCanSee(me),
  ]);
  return { ownerName: me.firstName, friends, seenBy };
}

/**
 * The friend's MemoryBank, only if the signed-in user may look inside it: they
 * invited its owner, an admin has not hidden that from them, and the owner is
 * not an admin.
 */
export async function findVisibleFriend(folderId: string): Promise<Assignment | null> {
  const me = await getInviter();
  if (!me || me.friendsHidden) return null;
  const friend = await findPersonFolder(folderId);
  if (!friend || friend.invitedBy?.toLowerCase() !== me.email.toLowerCase()) return null;
  return (await canSeeFiles(me.email, friend.email)) ? friend : null;
}

// One at a time per email, so a double click can't make two folders.
const inviting = new Set<string>();

/** Adds someone to the inviter's Story, in a MemoryBank of their own. */
export async function inviteFriend(
  inviter: Assignment,
  friend: UserIdentity,
): Promise<{ folderId: string }> {
  const email = friend.email.toLowerCase();
  const me = inviter.email.toLowerCase();
  const key = canonicalEmail(email);
  if (inviting.has(key)) throw new InviteError("That invite is already being sent.");
  inviting.add(key);
  try {
    const invited = await listInvitees(me);
    if (invited.some((p) => sameEmail(p.email, email))) {
      throw new InviteError("You’ve already invited them.");
    }
    // Someone already in MemoryBank is never moved or added again from here:
    // that would show their files to whoever typed their email.
    if (
      isBuiltInAdmin(email) ||
      (await findUserRow(email)) ||
      (await findUserFolder(email, { fresh: true }))
    ) {
      throw new InviteError("That person can’t be added from here. Please ask the MemoryBank team.");
    }
    if (invited.length >= MAX_INVITES) {
      throw new InviteError(
        `You’ve reached ${MAX_INVITES} invites. Please ask the MemoryBank team to add more.`,
      );
    }

    // Beside the inviter, wherever their folder sits inside the Story.
    const placed = await assignUser({ ...friend, email }, inviter.parentId, undefined, me);
    try {
      await upsertUserRow({
        ...friend,
        email,
        story: placed.story.name,
        folder: placed.folderName,
        status: "Active",
        role: "User",
        updatedBy: me,
      });
    } catch (err) {
      // They have their folder either way; signing up writes their row again.
      console.error("[friends] could not update the sheet", err);
    }
    return { folderId: placed.folderId };
  } finally {
    inviting.delete(key);
  }
}
