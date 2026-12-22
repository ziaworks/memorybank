import Link from "next/link";
import { redirect } from "next/navigation";
import AdminBar from "@/components/AdminBar";
import AdminUploads from "@/components/AdminUploads";
import FileBrowser from "@/components/FileBrowser";
import PageShell from "@/components/PageShell";
import { focusRing } from "@/components/ui";
import { requireStaffPage } from "@/lib/admin";
import {
  findBank,
  findPersonFolder,
  listAdminUploads,
  listAssignments,
  listBankFolders,
  listStories,
  listUserFiles,
} from "@/lib/drive";

export const dynamic = "force-dynamic";

export const metadata = { title: "MemoryBank folder | MemoryBank" };

const row = `flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-tint ${focusRing}`;

/**
 * A MemoryBank folder, open to admins whether or not anyone has signed in to
 * it: its files, what admins have added, and the people and folders inside.
 */
export default async function BankPage({ params }: { params: Promise<{ folderId: string }> }) {
  const { readOnly } = await requireStaffPage();
  const { folderId } = await params;
  const bank = await findBank(folderId);
  if (!bank) {
    // Someone's own folder has their page.
    const person = await findPersonFolder(folderId, { fresh: true });
    redirect(person ? `/admin/people/${folderId}` : "/");
  }

  const stories = await listStories();
  const [files, uploads, folders, people] = await Promise.all([
    listUserFiles(folderId),
    listAdminUploads(folderId),
    bank.parent ? [] : listBankFolders(folderId),
    // A folder inside a Story can hold people too, if a root folder was moved there in Drive.
    listAssignments(stories.filter((s) => s.id === (bank.parent?.id ?? folderId))).then((all) =>
      all.filter((p) => (bank.parent ? p.parentId === folderId : true)),
    ),
  ]);
  // A folder that only holds people is not listed: they are shown in its place.
  const otherFolders = folders.filter((f) => !people.some((p) => p.parentId === f.id));
  const filesUrl = `/api/admin/banks/${folderId}/files`;

  return (
    <PageShell>
      <AdminBar stories={stories} back readOnly={readOnly} />
      <header className="mt-2 text-center [overflow-wrap:anywhere]">
        <h1 className="title text-[clamp(2rem,6vw,3.5rem)] leading-[1.2]">{bank.name}</h1>
        {bank.parent && (
          <p className="mt-2 text-base sm:text-lg">
            In{" "}
            <Link
              href={`/admin/banks/${bank.parent.id}`}
              className={`underline underline-offset-4 ${focusRing}`}
            >
              {bank.parent.name}
            </Link>
          </p>
        )}
      </header>

      <main className="mt-6 space-y-6 sm:mt-8">
        {people.length > 0 && (
          <section className="panel" aria-labelledby="people-heading">
            <h2 id="people-heading" className="panel-head font-medium">
              People
            </h2>
            <ul className="divide-y-2 divide-orange/40">
              {people.map((p) => (
                <li key={p.folderId}>
                  <Link href={`/admin/people/${p.folderId}`} className={row}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">
                        {`${p.firstName} ${p.lastName}`.trim() || p.folderName}
                      </span>
                      <span className="block truncate text-sm text-ink/70">{p.email}</span>
                    </span>
                    <span aria-hidden className="text-2xl text-orange-ink">
                      ›
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="panel" aria-labelledby="files-heading">
          <h2 id="files-heading" className="panel-head font-medium">
            Files ({files.length})
          </h2>
          <div className="p-3 sm:p-5">
            <FileBrowser filesUrl={filesUrl} files={files} zip={{ from: "banks", folderId }} />
          </div>
        </section>

        <AdminUploads
          from="banks"
          folderId={folderId}
          filesUrl={filesUrl}
          files={uploads}
          readOnly={readOnly}
        />

        {otherFolders.length > 0 && (
          <section className="panel" aria-labelledby="folders-heading">
            <h2 id="folders-heading" className="panel-head font-medium">
              Folders
            </h2>
            <ul className="divide-y-2 divide-orange/40">
              {otherFolders.map((f) => (
                <li key={f.id}>
                  <Link href={`/admin/banks/${f.id}`} className={row}>
                    <span className="min-w-0 flex-1 truncate font-bold">{f.name}</span>
                    <span aria-hidden className="text-2xl text-orange-ink">
                      ›
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </PageShell>
  );
}
