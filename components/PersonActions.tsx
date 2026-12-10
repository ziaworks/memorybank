"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { StoryOption } from "@/components/AddUserDialog";
import { field, messageOf, postJson, smallButton } from "@/components/ui";

type Person = {
  email: string;
  firstName: string;
  lastName: string;
  storyId: string;
};

/** Move someone to another Story, change their admin access, or remove them. */
export default function PersonActions({
  person,
  stories,
  isAdmin,
  isSelf,
  isBuiltIn,
}: {
  person: Person;
  stories: StoryOption[];
  isAdmin: boolean;
  isSelf: boolean;
  isBuiltIn: boolean;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [confirming, setConfirming] = useState<"admin" | "remove" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const busy = saving || refreshing;

  async function run(action: () => Promise<string>) {
    setMsg(null);
    setSaving(true);
    try {
      setMsg({ ok: true, text: await action() });
      startRefresh(() => router.refresh());
    } catch (err) {
      setMsg({ ok: false, text: messageOf(err) });
    } finally {
      setSaving(false);
      setConfirming(null);
    }
  }

  const move = (storyId: string) =>
    run(async () => {
      const r = await postJson("/api/admin/assign", { ...person, storyId });
      return `Moved to ${r.storyName}.${r.sheetWarning ? ` ${r.sheetWarning}` : ""}`;
    });

  const setRole = (role: "admin" | "user") =>
    run(async () => {
      await postJson("/api/admin/role", { email: person.email, role });
      return role === "admin" ? "They are now an admin." : "They are no longer an admin.";
    });

  async function remove() {
    setMsg(null);
    setSaving(true);
    try {
      await postJson("/api/admin/remove", { email: person.email });
      router.push("/");
      router.refresh();
    } catch (err) {
      setMsg({ ok: false, text: messageOf(err) });
      setSaving(false);
      setConfirming(null);
    }
  }

  const confirm = (question: string, yes: string, onYes: () => void) => (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <p className="w-full text-center text-sm font-bold text-danger">{question}</p>
      <button
        type="button"
        onClick={onYes}
        disabled={busy}
        className={`${smallButton} border-danger! text-danger!`}
      >
        {yes}
      </button>
      <button type="button" onClick={() => setConfirming(null)} disabled={busy} className={smallButton}>
        Cancel
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <label className="label block">
        Story
        <select
          className={`${field} mt-1 font-normal not-italic`}
          value={person.storyId}
          disabled={busy}
          onChange={(e) => move(e.target.value)}
        >
          {stories.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>

      {confirming === "admin" ? (
        confirm(
          "Make them an admin? They will see everyone’s files and can add or remove people.",
          "Make admin",
          () => setRole("admin"),
        )
      ) : confirming === "remove" ? (
        confirm(
          "Remove their access? Their folder and files stay in Drive.",
          "Remove access",
          remove,
        )
      ) : (
        !isSelf && (
          <div className="grid grid-cols-2 gap-3">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => setRole("user")}
                disabled={busy || isBuiltIn}
                title={isBuiltIn ? "This admin is built in" : undefined}
                className={smallButton}
              >
                Remove admin
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming("admin")}
                disabled={busy}
                className={smallButton}
              >
                Make admin
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirming("remove")}
              disabled={busy}
              className={smallButton}
            >
              Remove access
            </button>
          </div>
        )
      )}

      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={`border-2 px-3 py-2 text-sm ${msg.ok ? "border-orange" : "border-danger text-danger"}`}
        >
          {msg.text}
        </p>
      )}
    </div>
  );
}
