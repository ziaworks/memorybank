import AddUserLink from "@/components/AddUserLink";
import AdminBar from "@/components/AdminBar";
import PageShell from "@/components/PageShell";
import UserList, { type UserEntry } from "@/components/UserList";
import { addedAdmins, addedViewers, builtInAdmins, requireStaffPage } from "@/lib/admin";
import { listAssignments, listStories, type Assignment, type Story } from "@/lib/drive";
import { listUserRows, type UserRow } from "@/lib/sheet";

export const dynamic = "force-dynamic";

export const metadata = { title: "User List | MemoryBank" };

/** Everyone who uses MemoryBank, and whether they are an admin or a viewer. */
export default async function UsersPage() {
  const { email: me, readOnly } = await requireStaffPage();

  let stories: Story[] = [];
  let people: Assignment[] = [];
  let rows: UserRow[] = [];
  let failed = false;
  try {
    stories = await listStories();
    [people, rows] = await Promise.all([listAssignments(stories), listUserRows()]);
  } catch (err) {
    console.error("[admin/users] could not load Drive data", err);
    failed = true;
  }

  const builtIn = builtInAdmins();
  const admins = new Set([...builtIn, ...addedAdmins(rows)]);
  const viewers = new Set(addedViewers(rows));
  const rowOf = new Map(rows.map((r) => [r.Email?.toLowerCase(), r]));
  const placeOf = new Map(people.map((p) => [p.email.toLowerCase(), p]));
  // Admins, everyone with a folder, and everyone in the sheet who was not removed.
  const emails = new Set([
    ...builtIn,
    ...placeOf.keys(),
    ...rows.filter((r) => r.Email && r.Status !== "Removed").map((r) => r.Email.toLowerCase()),
  ]);

  const users: UserEntry[] = [...emails].map((email) => {
    const row = rowOf.get(email);
    const place = placeOf.get(email);
    const name = `${row?.["First Name"] ?? ""} ${row?.["Last Name"] ?? ""}`.trim();
    return {
      email,
      name: name || place?.folderName || "",
      role: admins.has(email) ? "Admin" : viewers.has(email) ? "Viewer" : "User",
      story: place?.storyName ?? "",
      storyId: place?.storyId ?? "",
      folderId: place?.folderId ?? null,
      fixed: email === me ? "You" : builtIn.includes(email) ? "Built in" : null,
    };
  });
  // Admins first, then by name.
  users.sort(
    (a, b) =>
      a.role.localeCompare(b.role) ||
      (a.name || a.email).localeCompare(b.name || b.email, undefined, { sensitivity: "base" }),
  );

  return (
    <PageShell>
      <AdminBar stories={stories} readOnly={readOnly} />
      <header className="mt-2 text-center">
        <h1 className="title text-[clamp(2.4rem,7vw,4.5rem)] leading-[1.2]">User List</h1>
        <AddUserLink stories={stories} />
      </header>

      <main className="mx-auto mt-6 w-full max-w-2xl sm:mt-8">
        {failed ? (
          <div role="alert" className="panel p-6 text-center text-danger">
            We could not load the list of users. Please try again.
          </div>
        ) : (
          <UserList users={users} folders={stories} />
        )}
      </main>
    </PageShell>
  );
}
