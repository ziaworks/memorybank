import { Suspense } from "react";
import Link from "next/link";
import AdminBar from "@/components/AdminBar";
import Headline from "@/components/Headline";
import PageShell from "@/components/PageShell";
import WaitingList from "@/components/WaitingList";
import { canonicalEmail } from "@/lib/email";
import { addedAdmins, builtInAdmins } from "@/lib/admin";
import {
  countStoryFiles,
  isDriveConfigured,
  listAssignments,
  listLooseFolders,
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

/** "[ 123 files ]" beside a MemoryBank's name, once the files have been counted. */
async function FileCount({
  counts,
  ids,
}: {
  counts: Promise<Map<string, number> | null>;
  ids: string[];
}) {
  const found = await counts;
  if (!found) return null;
  const total = ids.reduce((sum, id) => sum + (found.get(id) ?? 0), 0);
  return (
    <span className="whitespace-nowrap">
      {" "}
      [ {total.toLocaleString("en-US")} {total === 1 ? "file" : "files"} ]
    </span>
  );
}

/** The admin's home page: the Stories and the people in them. */
export default async function AdminHome({ readOnly = false }: { readOnly?: boolean }) {
  let stories: Story[] = [];
  let people: Assignment[] = [];
  let rows: UserRow[] = [];
  let loose = new Map<string, { id: string; name: string }[]>();
  let setupError: string | null = null;

  if (!isDriveConfigured()) {
    setupError = "Storage is not configured yet. Add the Drive environment variables (see README).";
  } else {
    try {
      stories = await listStories();
      let looseByStory: [string, { id: string; name: string }[]][];
      [people, rows, looseByStory] = await Promise.all([
        listAssignments(stories),
        listUserRows(),
        Promise.all(
          stories
            .filter((s) => !s.adminProject)
            .map(async (s): Promise<[string, { id: string; name: string }[]]> => [
              s.id,
              await listLooseFolders(s.id),
            ]),
        ),
      ]);
      loose = new Map(looseByStory);
      if (stories.length === 0) {
        setupError = "No Story folders were found inside the MemoryBank root folder.";
      }
    } catch (err) {
      console.error("[admin] could not load Drive data", err);
      setupError =
        "We could not read the MemoryBank folder. Check that the owner account can edit it and that DRIVE_ROOT_FOLDER_ID is correct.";
    }
  }

  const known = new Map(rows.map((r) => [canonicalEmail(r.Email), r]));

  // The screens read Story names from Drive; the spreadsheet has to be told.
  const storyOf = new Map(people.map((p) => [canonicalEmail(p.email), p.storyName]));
  const outOfDate = [...storyOf].some(([email, name]) => {
    const row = known.get(email);
    return row && row["Assigned to"] !== name.trim();
  });
  // A viewer's visit changes nothing, so it leaves this to the next admin's.
  if (outOfDate && !readOnly) {
    try {
      await syncStoryNames(storyOf);
    } catch (err) {
      console.error("[admin] could not update Story names in the sheet", err);
    }
  }
  const adminEmails = [...builtInAdmins(), ...addedAdmins(rows)].map(canonicalEmail);

  const placed = new Set(people.map((p) => canonicalEmail(p.email)));
  const waiting = rows
    .filter((r) => {
      const email = canonicalEmail(r.Email);
      return email && r.Status === "Pending" && !placed.has(email) && !adminEmails.includes(email);
    })
    .map((r) => ({ email: r.Email, firstName: r["First Name"], lastName: r["Last Name"] }));

  // The Admin Folder has its own page.
  const shown = stories.filter((s) => !s.adminProject);

  // Not awaited: counting takes longer, and the page shows without it.
  const counts = countStoryFiles(shown.map((s) => s.id)).catch((err) => {
    console.error("[admin] could not count files", err);
    return null;
  });

  // A folder made for someone with "Add New" is listed inside the folder they
  // started in, not on its own.
  const nested = new Map<string, { in: string; owner: Assignment }>();
  for (const story of shown) {
    const owner = people.find((p) => p.email.toLowerCase() === story.rootFor);
    const home = shown.find((s) => s.id === owner?.homeStoryId);
    if (owner && home && home.id !== story.id) nested.set(story.id, { in: home.id, owner });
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
      <AdminBar stories={stories} readOnly={readOnly} />
      <header className="mt-2 text-center">
        <Headline size="page" />
        <p className="mt-2 text-balance text-base leading-relaxed sm:text-lg">
          Choose a Person or a MemoryBank to open it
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
                  No Story folders yet.
                </p>
              )}
              {sections.map((story) => {
                // Everyone in this MemoryBank, including people whose root folder was moved inside it.
                const members = people.filter((p) => p.storyId === story.id);
                const inside = shown.filter((s) => nested.get(s.id)?.in === story.id);
                // A folder that only holds people is not listed: they are shown in its place.
                const folders = (loose.get(story.id) ?? []).filter(
                  (f) => !people.some((p) => p.parentId === f.id),
                );
                return (
                  <section key={story.id} className="panel">
                    <h2 className="panel-head p-0! font-medium [overflow-wrap:anywhere]">
                      <Link
                        href={`/admin/banks/${story.id}`}
                        className="block min-h-12 px-4 py-3 hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
                      >
                        {story.name}
                        <Suspense>
                          <FileCount counts={counts} ids={[story.id, ...inside.map((s) => s.id)]} />
                        </Suspense>{" "}
                        <span aria-hidden>›</span>
                      </Link>
                    </h2>
                    {members.length === 0 && inside.length === 0 && folders.length === 0 ? (
                      <ul>
                        <Row
                          href={`/admin/banks/${story.id}`}
                          title="Open MemoryBank"
                          detail="No one has signed up to it yet"
                        />
                      </ul>
                    ) : (
                      <ul className="divide-y-2 divide-orange/40">
                        {members.map(personRow)}
                        {folders.map((f) => (
                          <Row
                            key={f.id}
                            folder
                            href={`/admin/banks/${f.id}`}
                            title={f.name}
                            detail="Folder"
                          />
                        ))}
                        {inside.map((folder) => {
                          const there = people.filter((p) => p.parentId === folder.id);
                          return (
                            <Row
                              key={folder.id}
                              folder
                              href={`/admin/banks/${folder.id}`}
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

            <WaitingList people={waiting} stories={stories} />
          </>
        )}
      </main>
    </PageShell>
  );
}
