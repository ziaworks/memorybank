"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import InviteButton from "@/components/InviteButton";
import InviteFriendDialog from "@/components/InviteFriendDialog";
import { focusRing } from "@/components/ui";
import type { Friend } from "@/lib/friends";

const action = `label flex min-h-10 items-center text-sm underline underline-offset-4 disabled:no-underline ${focusRing}`;

/** The invitation button under the uploader, and the people already invited. */
export default function FriendsAndFamily({
  ownerName,
  friends,
}: {
  ownerName: string;
  /** Null when an admin has hidden the list. */
  friends: Friend[] | null;
}) {
  const router = useRouter();
  const [inviting, setInviting] = useState(false);
  // Just invited, shown at once: Drive can take a few seconds to list them.
  const [added, setAdded] = useState<Friend[]>([]);
  const list = friends && [
    ...friends,
    ...added.filter((a) => !friends.some((f) => f.email === a.email)),
  ];

  return (
    <div className="space-y-4">
      {/* Its text is sized from this box, so it stays on one line on any screen. */}
      <div className="@container">
        <button
          type="button"
          onClick={() => setInviting(true)}
          style={{ fontSize: "min(1.2rem, 3.5cqi)" }}
          className={`flex min-h-14 w-full items-center justify-center whitespace-nowrap border-2 border-brown bg-orange-deep px-1 font-bold text-ink transition hover:bg-orange ${focusRing}`}
        >
          Invite your Friends and Family to your MemoryBank!
        </button>
      </div>

      {list && list.length > 0 && (
        <section className="panel" aria-labelledby="friends-heading">
          <h2 id="friends-heading" className="panel-head font-medium [overflow-wrap:anywhere]">
            {ownerName ? `${ownerName}’s` : "Your"} Friends and Family
          </h2>
          <ul className="divide-y-2 divide-orange/40">
            {list.map((f) => (
              <li key={f.email} className="px-4 py-3 [overflow-wrap:anywhere]">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block font-bold">{f.name}</span>
                    <span className="block text-sm text-ink/70">{f.email}</span>
                  </span>
                  <span className="label shrink-0 text-sm">
                    <span className="sr-only">Status: </span>
                    {f.joined ? "Joined" : "Invited"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <Link href={`/friends/${f.folderId}`} className={action}>
                    See files ({f.fileCount})
                  </Link>
                  {!f.joined && (
                    <InviteButton
                      email={f.email}
                      endpoint="/api/friends/invite"
                      label="Send invite again"
                      className={action}
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {inviting && (
        <InviteFriendDialog
          onInvited={(friend) => {
            setAdded((a) => [...a, friend]);
            router.refresh();
          }}
          onClose={() => setInviting(false)}
        />
      )}
    </div>
  );
}
