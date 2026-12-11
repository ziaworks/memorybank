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
 * One thing in a folder's list that can be opened. `folder` marks a folder kept
 * inside this one, and `children` is what is listed inside that.
 */
function Row({
  href,
  title,
  detail,
  folder = false,
  children,
}: {
  href: string;
  title: string;
  detail: string;
  folder?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-tint focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-ink"
      >
        {folder && (
          <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-orange" fill="currentColor">
            <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4H9l2.2 2.5h7.3A2.5 2.5 0 0 1 21 9v8.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z" />
          </svg>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{title}</span>
          <span className="block truncate text-sm text-ink/70">{detail}</span>
        </span>
        <span aria-hidden className="text-2xl text-orange-ink">
          ›
        </span>
      </Link>
      {children}
    </li>
  );
}

/**
 * The admin's home page: the Stories and the people in them. With
 * `adminFolders` it is the page for the admins' shared project folders instead.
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

  // On the home page, a folder made for someone with "Add New" is listed inside
  // the folder they started in, not on its own.
  const nested = new Map<string, { in: string; owner: Assignment }>();
  if (!adminFolders) {
    for (const story of shown) {
      const owner = people.find((p) => p.email.toLowerCase() === story.rootFor);
      const home = shown.find((s) => s.id === owner?.homeStoryId);
      if (owner && home && home.id !== story.id) nested.set(story.id, { in: home.id, owner });
    }
  }
  const sections = shown.filter((s) => {
    const place = nested.get(s.id);
    // One whose home is itself nested keeps its own place, so it is never lost.
    return !place || nested.has(place.in);
  });
  const personRow = (p: Assignment) => (
    <Row
      key={p.folderId}
      href={`/admin/people/${p.folderId}`}
      title={`${p.firstName} ${p.lastName}`.trim() || p.folderName}
      detail={p.email}
    />
  );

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
          {adminFolders
            ? "Choose a folder to see its project files"
            : "Choose a Person to see their MemoryBank"}
        </p>
      </header>

      <main className="mt-6 sm:mt-8">
        {setupError ? (
          <div role="alert" className="panel mx-auto max-w-xl p-6 text-center text-danger">
            {setupError}
          </div>
        ) : (
          <>
            {/* One column that widens and narrows with the window. */}
            <div className="flex w-full flex-col gap-4">
              {shown.length === 0 && (
                <p className="panel px-4 py-4 text-center text-ink/70">
                  {adminFolders ? "No admin folders yet." : "No Story folders yet."}
                </p>
              )}
              {sections.map((story) => {
                const members = people.filter((p) => p.storyId === story.id);
                const inside = shown.filter((s) => nested.get(s.id)?.in === story.id);
                // In an admin folder it is the folder that opens: an admin's own
                // MemoryBank is private. Any users kept there are still listed.
                const listed = adminFolders
                  ? members.filter((p) => !adminEmails.includes(p.email.toLowerCase()))
                  : members;
                return (
                  <section key={story.id} className="panel">
                    <h2 className="panel-head font-medium [overflow-wrap:anywhere]">
                      {story.name}
                    </h2>
                    {!adminFolders && members.length === 0 && inside.length === 0 ? (
                      <p className="px-4 py-4 text-center text-ink/70">No users yet.</p>
                    ) : (
                      <ul className="divide-y-2 divide-orange/40">
                        {adminFolders && (
                          <Row
                            href={`/admin/folders/${story.id}`}
                            title="Project files"
                            detail="Shared with all admins"
                          />
                        )}
                        {listed.map(personRow)}
                        {inside.map((folder) => {
                          const there = people.filter((p) => p.storyId === folder.id);
                          const { owner } = nested.get(folder.id)!;
                          return (
                            // Opens its person's page, where they can be moved into it.
                            <Row
                              key={folder.id}
                              folder
                              href={`/admin/people/${owner.folderId}`}
                              title={folder.name}
                              detail={there.length ? "Folder" : "Empty folder"}
                            >
                              {there.length > 0 && (
                                <ul className="divide-y-2 divide-orange/40 border-t-2 border-orange/40 pl-9">
                                  {there.map(personRow)}
                                </ul>
                              )}
                            </Row>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>

            {!adminFolders && waiting.length > 0 && (
              <div className="mt-8">
                <WaitingList people={waiting} stories={stories} />
              </div>
            )}
          </>
        )}
      </main>
    </PageShell>
  );
}
