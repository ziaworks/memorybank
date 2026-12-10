"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type Story = { id: string; name: string };
type Assignment = {
  email: string;
  firstName: string;
  lastName: string;
  folderId: string;
  folderName: string;
  storyId: string;
  storyName: string;
};

type Msg = { kind: "ok" | "error"; text: string } | null;

const field =
  "min-h-11 w-full border-2 border-orange bg-cream px-3 py-2 text-base text-ink placeholder:text-ink/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink";

async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    sheetWarning?: string;
    folderName?: string;
    storyName?: string;
    moved?: boolean;
  };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

export default function AdminPanel({
  stories,
  assignments,
}: {
  stories: Story[];
  assignments: Assignment[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", storyId: "" });

  const refresh = () => startTransition(() => router.refresh());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const r = await post("/api/admin/assign", form);
      setMsg({
        kind: "ok",
        text: `${r.folderName} was assigned to ${r.storyName}.${r.sheetWarning ? ` ${r.sheetWarning}` : ""}`,
      });
      setForm({ firstName: "", lastName: "", email: "", storyId: form.storyId });
      refresh();
    } catch (err) {
      setMsg({ kind: "error", text: err instanceof Error ? err.message : "Something went wrong." });
    } finally {
      setBusy(false);
    }
  }

  async function changeStory(a: Assignment, storyId: string) {
    if (storyId === a.storyId) return;
    setMsg(null);
    setRowBusy(a.email);
    try {
      const r = await post("/api/admin/assign", {
        firstName: a.firstName,
        lastName: a.lastName,
        email: a.email,
        storyId,
      });
      setMsg({
        kind: "ok",
        text: `${r.folderName} moved to ${r.storyName}.${r.sheetWarning ? ` ${r.sheetWarning}` : ""}`,
      });
      refresh();
    } catch (err) {
      setMsg({ kind: "error", text: err instanceof Error ? err.message : "Something went wrong." });
    } finally {
      setRowBusy(null);
    }
  }

  async function remove(a: Assignment) {
    if (
      !window.confirm(
        `Remove access for ${a.folderName} (${a.email})? Their folder and files stay in Drive.`,
      )
    )
      return;
    setMsg(null);
    setRowBusy(a.email);
    try {
      const r = await post("/api/admin/remove", { email: a.email });
      setMsg({
        kind: "ok",
        text: `Access removed for ${a.folderName}.${r.sheetWarning ? ` ${r.sheetWarning}` : ""}`,
      });
      refresh();
    } catch (err) {
      setMsg({ kind: "error", text: err instanceof Error ? err.message : "Something went wrong." });
    } finally {
      setRowBusy(null);
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-xl grid-cols-1 gap-6 lg:max-w-none lg:grid-cols-2">
      <section className="panel lg:self-start" aria-labelledby="assign-heading">
        <h2 id="assign-heading" className="panel-head font-medium">
          Assign a user
        </h2>
        <form onSubmit={submit} className="space-y-4 p-4 sm:p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="first" className="label mb-1 block">
                First name
              </label>
              <input
                id="first"
                className={field}
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                autoComplete="off"
                required
              />
            </div>
            <div>
              <label htmlFor="last" className="label mb-1 block">
                Last name
              </label>
              <input
                id="last"
                className={field}
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                autoComplete="off"
                required
              />
            </div>
          </div>
          <div>
            <label htmlFor="email" className="label mb-1 block">
              Sign-in email
            </label>
            <input
              id="email"
              type="email"
              inputMode="email"
              className={field}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="name@example.com"
              autoComplete="off"
              required
            />
          </div>
          <div>
            <label htmlFor="story" className="label mb-1 block">
              Story folder
            </label>
            <select
              id="story"
              className={field}
              value={form.storyId}
              onChange={(e) => setForm({ ...form, storyId: e.target.value })}
              required
            >
              <option value="" disabled>
                Choose 1 of {stories.length}…
              </option>
              {stories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="flex min-h-12 w-full items-center justify-center border-2 border-brown bg-orange-deep px-5 py-3 text-base font-semibold text-ink transition hover:bg-orange focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink disabled:cursor-wait disabled:opacity-60"
          >
            {busy ? "Assigning…" : "Assign user"}
          </button>
          <p className="text-center text-sm leading-relaxed text-ink/80">
            A folder named with their first and last name is created inside the chosen Story.
            Assigning an email that already exists moves their folder to the new Story.
          </p>
          {msg && (
            <p
              role={msg.kind === "error" ? "alert" : "status"}
              className={`border-2 px-3 py-2 text-sm ${
                msg.kind === "error" ? "border-danger text-danger" : "border-orange text-ink"
              }`}
            >
              {msg.text}
            </p>
          )}
        </form>
      </section>

      <section className="panel" aria-labelledby="users-heading">
        <h2 id="users-heading" className="panel-head font-medium">
          Assigned users ({assignments.length})
        </h2>
        <div className="p-4 sm:p-5" aria-busy={pending}>
          {assignments.length === 0 ? (
            <p className="text-base leading-relaxed">
              No one is assigned yet. Add a user and they can sign in with that email
              address.
            </p>
          ) : (
            <ul className="space-y-3">
              {assignments.map((a) => (
                <li key={a.folderId} className="border-2 border-orange p-3 sm:p-4">
                  <div className="flex flex-col items-start gap-y-1 sm:flex-row sm:justify-between sm:gap-x-4">
                    <div className="min-w-0 max-w-full">
                      <p className="truncate font-semibold">{a.folderName}</p>
                      <p className="truncate text-sm text-ink/75">{a.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(a)}
                      disabled={rowBusy === a.email}
                      className="label -mx-2 min-h-11 px-2 text-sm hover:underline focus-visible:outline-2 focus-visible:outline-orange-ink disabled:opacity-50"
                    >
                      Remove access
                    </button>
                  </div>
                  <div className="mt-2">
                    <label htmlFor={`story-${a.folderId}`} className="label mb-1 block text-sm">
                      Story
                    </label>
                    <select
                      id={`story-${a.folderId}`}
                      className={field}
                      value={a.storyId}
                      disabled={rowBusy === a.email}
                      onChange={(e) => changeStory(a, e.target.value)}
                    >
                      {stories.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
