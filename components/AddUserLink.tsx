"use client";

import { useState } from "react";
import AddUserDialog, { type StoryOption } from "@/components/AddUserDialog";
import { focusRing } from "@/components/ui";

/** "Add New User", opening the same pop-up as the menu. */
export default function AddUserLink({ stories }: { stories: StoryOption[] }) {
  const [adding, setAdding] = useState(false);

  return (
    <>
      <button
        type="button"
        data-edit
        onClick={() => setAdding(true)}
        className={`label mt-2 inline-flex min-h-11 items-center underline underline-offset-4 ${focusRing}`}
      >
        Add New User
      </button>
      {adding && <AddUserDialog stories={stories} onClose={() => setAdding(false)} />}
    </>
  );
}
