import { redirect } from "next/navigation";
import AdminBar from "@/components/AdminBar";
import AdminUploads from "@/components/AdminUploads";
import FileBrowser from "@/components/FileBrowser";
import PageShell from "@/components/PageShell";
import PersonActions from "@/components/PersonActions";
import { addedAdmins, canSeeFiles, isBuiltInAdmin, requireStaffPage } from "@/lib/admin";
import {
  findPersonFolder,
  listAdminUploads,
  listStories,
  listUserFiles,
  nextRootFolderName,
  rootFoldersOf,
} from "@/lib/drive";
import { findUserRow } from "@/lib/sheet";

export const dynamic = "force-dynamic";

export const metadata = { title: "User files | MemoryBank" };

/** One person: their details, everything they have added, and their access. */
export default async function PersonPage({ params }: { params: Promise<{ folderId: string }> }) {
  const { email: me, readOnly } = await requireStaffPage();
  const { folderId } = await params;
  const person = await findPersonFolder(folderId, { fresh: true });
  if (!person) redirect("/");

  const email = person.email.toLowerCase();
  const fullName = `${person.firstName} ${person.lastName}`.trim();
  // If that can't be checked, nothing is shown.
  const open = await canSeeFiles(me, email).catch(() => false);
  const [stories, files, uploads, row] = await Promise.all([
    listStories(),
    open ? listUserFiles(folderId) : null,
    open ? listAdminUploads(folderId) : null,
    findUserRow(email).catch((err) => {
      console.error("[admin/person] could not read the user database", err);
      return null;
    }),
  ]);
  const isBuiltIn = isBuiltInAdmin(email);
  const isAdmin = isBuiltIn || (row ? addedAdmins([row]).length > 0 : false);
  const inAdminFolder = stories.some((s) => s.id === person.storyId && s.adminProject);
  const release = row?.["Release Link"];
  const own = rootFoldersOf(person, stories);
  const phone = row?.["Phone Number"];
  // A phone link takes digits only, with the country's "+" if it was written.
  const dial = (phone?.trim().startsWith("+") ? "+" : "") + (phone ?? "").replace(/\D/g, "");

  return (
    <PageShell>
      <AdminBar stories={stories} back readOnly={readOnly} />
      <header className="mt-2 text-center [overflow-wrap:anywhere]">
        <h1 className="title text-[clamp(2rem,6vw,3.5rem)] leading-[1.2]">
          {fullName ? `${fullName}’s MemoryBank` : person.folderName}
        </h1>
        <p className="mt-2 text-base sm:text-lg">
          {person.storyName}
          {isAdmin && " · Admin"}
        </p>
        <p className="mt-1 text-ink/75">
          <a href={`mailto:${person.email}`} className="underline underline-offset-4">
            {person.email}
          </a>
          {phone && (
            <>
              {" · "}
              {/* Only something with enough digits to dial becomes a call link. */}
              {dial.replace("+", "").length >= 7 ? (
                <a href={`tel:${dial}`} className="whitespace-nowrap underline underline-offset-4">
                  {phone}
                </a>
              ) : (
                phone
              )}
            </>
          )}
        </p>
        <p className="mt-1">
          {release?.startsWith("https://") ? (
            <a
              href={`/api/admin/people/${folderId}/release`}
              className="label underline underline-offset-4"
            >
              Download Release
            </a>
          ) : (
            <span className="text-ink/75">Has not signed the release yet.</span>
          )}
        </p>
      </header>

      <main className="mt-6 space-y-6 sm:mt-8">
        <section className="panel" aria-labelledby="files-heading">
          <h2 id="files-heading" className="panel-head font-medium">
            {files ? `Files (${files.length})` : "Private"}
          </h2>
          <div className="p-3 sm:p-5">
            {files ? (
              <FileBrowser
                filesUrl={`/api/admin/people/${folderId}/files`}
                files={files}
                zip={{ from: "people", folderId }}
              />
            ) : (
              <p className="py-4 text-center text-ink/75">
                Only {person.firstName || "its owner"} can see what&rsquo;s in this MemoryBank.
              </p>
            )}
          </div>
        </section>

        {/* Admins fill their own from their own page. */}
        {uploads && !isAdmin && (
          <AdminUploads
            from="people"
            folderId={folderId}
            filesUrl={`/api/admin/people/${folderId}/files`}
            files={uploads}
            readOnly={readOnly}
          />
        )}

        <section className="panel mx-auto max-w-xl" aria-labelledby="manage-heading">
          <h2 id="manage-heading" className="panel-head font-medium">
            Manage
          </h2>
          <div className="p-4 sm:p-5">
            <PersonActions
              person={{
                email: person.email,
                firstName: person.firstName,
                lastName: person.lastName,
                storyId: person.storyId,
              }}
              folderId={folderId}
              stories={own}
              otherStories={stories.filter((s) => !s.adminProject && !own.some((o) => o.id === s.id))}
              nextFolderName={nextRootFolderName(person, stories)}
              isAdmin={isAdmin}
              isSelf={email === me}
              isBuiltIn={isBuiltIn}
              inAdminFolder={inAdminFolder}
              friendsVisible={!person.friendsHidden}
              readOnly={readOnly}
            />
          </div>
        </section>
      </main>
    </PageShell>
  );
}
