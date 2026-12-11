import Link from "next/link";
import AdminBar from "@/components/AdminBar";
import Headline from "@/components/Headline";
import PageShell from "@/components/PageShell";
import WaitingList from "@/components/WaitingList";
import { addedAdmins, builtInAdmins } from "@/lib/admin";
import {
  isDriveConfigured,
  listAssignments,
  listStories,
  type Assignment,
  type Story,
} from "@/lib/drive";
import { listUserRows, syncStoryNames, type UserRow } from "@/lib/sheet";

/**
 * The admin's home page: the Stories and the people in them. With
 * `adminFolders` it is the page for the admins' project folders instead.
 */
export default async function AdminHome({ adminFolders = false }: { adminFolders?: boolean }) {
  let stories: Story[] = [];
  let people: Assignment[] = [];
  let rows: UserRow[] = [];
  let setupError: string | null = null;

  if (!isDriveConfigured()) {
    setupError = "Storage is not configured yet. Add the Drive environment variables (see README).";
  } else {
    try {
      stories = await listStories();
      [people, rows] = await Promise.all([listAssignments(stories), listUserRows()]);
      if (stories.length === 0) {
        setupError = "No Story folders were found inside the MemoryBank root folder.";
      }
    } catch (err) {
      console.error("[admin] could not load Drive data", err);
      setupError =
        "We could not read the MemoryBank folder. Check that the owner account can edit it and that DRIVE_ROOT_FOLDER_ID is correct.";
    }
  }

  const known = new Map(rows.map((r) => [r.Email?.toLowerCase(), r]));

  // The screens read Story names from Drive; the spreadsheet has to be told.
  const storyOf = new Map(people.map((p) => [p.email.toLowerCase(), p.storyName]));
  const outOfDate = [...storyOf].some(([email, name]) => {
    const row = known.get(email);
    return row && row["Assigned to"] !== name.trim();
  });
  if (outOfDate) {
    try {
      await syncStoryNames(storyOf);
    } catch (err) {
      console.error("[admin] could not update Story names in the sheet", err);
    }
  }
  const adminEmails = [...builtInAdmins(), ...addedAdmins(rows)];

  const placed = new Set(people.map((p) => p.email.toLowerCase()));
  const waiting = rows
    .filter((r) => {
      const email = r.Email?.toLowerCase();
      return email && r.Status === "Pending" && !placed.has(email) && !adminEmails.includes(email);
    })
    .map((r) => ({ email: r.Email, firstName: r["First Name"], lastName: r["Last Name"] }));

  const shown = stories.filter((s) => s.adminProject === adminFolders);

  return (
    <PageShell>
      <AdminBar stories={stories} inAdminFolders={adminFolders} />
      <header className="mt-2 text-center">
        {adminFolders ? (
          <h1 className="title text-[clamp(2.4rem,7vw,4.5rem)] leading-[1.2]">Admin Folders</h1>
        ) : (
          <Headline size="page" />
        )}
        <p className="mt-2 text-balance text-base leading-relaxed sm:text-lg">
          Choose a Person to see their MemoryBank
        </p>
      </header>

      <main className="mt-6 sm:mt-8">
        {setupError ? (
          <div role="alert" className="panel mx-auto max-w-xl p-6 text-center text-danger">
            {setupError}
          </div>
        ) : (
          <>
            <div className="mx-auto flex max-w-xl flex-wrap justify-center gap-4 md:max-w-none">
              {shown.length === 0 && (
                <p className="panel w-full max-w-xl px-4 py-4 text-center text-ink/70">
                  {adminFolders ? "No admin folders yet." : "No Story folders yet."}
                </p>
              )}
              {shown.map((story) => {
                const members = people.filter((p) => p.storyId === story.id);
                return (
                  <section
                    key={story.id}
                    className="panel w-full md:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-2rem)/3)]"
                  >
                    <h2 className="panel-head font-medium [overflow-wrap:anywhere]">
                      {story.name}
                      {members.length > 1 && ` (${members.length})`}
                    </h2>
                    {members.length === 0 ? (
                      <p className="px-4 py-4 text-center text-ink/70">No users yet.</p>
                    ) : (
                      <ul className="divide-y-2 divide-orange/40">
                        {members.map((p) => (
                          <li key={p.folderId}>
                            <Link
                              href={`/admin/people/${p.folderId}`}
                              className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-tint focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-ink"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-bold">{p.folderName}</span>
                                <span className="block truncate text-sm text-ink/70">
                                  {p.email}
                                </span>
                              </span>
                              <span aria-hidden className="text-2xl text-orange-ink">
                                ›
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>

            {!adminFolders && waiting.length > 0 && (
              <div className="mx-auto mt-8 max-w-xl">
                <WaitingList people={waiting} stories={stories} />
              </div>
            )}
          </>
        )}
      </main>
    </PageShell>
  );
}
