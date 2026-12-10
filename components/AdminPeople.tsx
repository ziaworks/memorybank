"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import AddUserDialog, { type PersonDraft, type StoryOption } from "@/components/AddUserDialog";
import { messageOf, postJson, smallButton } from "@/components/ui";

/** People who have signed up but are not in a Story yet. */
export function WaitingList({
  people,
  stories,
}: {
  people: PersonDraft[];
  stories: StoryOption[];
}) {
  const [adding, setAdding] = useState<PersonDraft | null>(null);

  return (
    <section className="panel" aria-labelledby="waiting-heading">
      <h2 id="waiting-heading" className="panel-head font-medium">
        Waiting for a Story ({people.length})
      </h2>
      <ul className="divide-y-2 divide-orange/40">
        {people.map((p) => (
          <li key={p.email} className="flex items-center gap-3 px-4 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">
                {`${p.firstName} ${p.lastName}`.trim() || p.email}
              </span>
              <span className="block truncate text-sm text-ink/70">{p.email}</span>
            </span>
            <button type="button" onClick={() => setAdding(p)} className={`${smallButton} shrink-0`}>
              Add
            </button>
          </li>
        ))}
      </ul>
      {adding && (
        <AddUserDialog stories={stories} person={adding} onClose={() => setAdding(null)} />
      )}
    </section>
  );
}

export type AdminEntry = { email: string; name: string; removable: boolean };

export function AdminList({ admins }: { admins: AdminEntry[] }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove(email: string) {
    setBusy(true);
    setError(null);
    try {
      await postJson("/api/admin/role", { email, role: "user" });
      router.refresh();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  }

  return (
    <section className="panel" aria-labelledby="admins-heading">
      <h2 id="admins-heading" className="panel-head font-medium">
        Admins ({admins.length})
      </h2>
      {error && (
        <p role="alert" className="px-4 pt-3 text-sm text-danger">
          {error}
        </p>
      )}
      <ul className="divide-y-2 divide-orange/40">
        {admins.map((a) => (
          <li key={a.email} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">{a.name || a.email}</span>
              {a.name && <span className="block truncate text-sm text-ink/70">{a.email}</span>}
            </span>
            {!a.removable ? null : confirming === a.email ? (
              <span className="flex w-full items-center justify-end gap-2 sm:w-auto">
                <span className="text-sm font-bold text-danger">Remove admin?</span>
                <button
                  type="button"
                  onClick={() => remove(a.email)}
                  disabled={busy}
                  className={`${smallButton} border-danger! text-danger!`}
                >
                  Remove
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(null)}
                  disabled={busy}
                  className={smallButton}
                >
                  Keep
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(a.email)}
                className={`${smallButton} shrink-0`}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
