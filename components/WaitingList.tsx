"use client";

import { useState } from "react";
import AddUserDialog, { type PersonDraft, type StoryOption } from "@/components/AddUserDialog";
import { smallButton } from "@/components/ui";

/** People who have signed up but are not in a Story yet. */
export default function WaitingList({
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
