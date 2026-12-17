import AdminBar from "@/components/AdminBar";
import PageShell from "@/components/PageShell";
import ProjectFiles from "@/components/ProjectFiles";
import { listSharedFolder, listStories, type SharedFolder } from "@/lib/drive";

/** The Admin Folder, or a folder inside it: any admin can work in it. */
export default async function AdminWorkspace({
  folder,
  readOnly = false,
}: {
  folder: SharedFolder;
  readOnly?: boolean;
}) {
  const [stories, entries] = await Promise.all([listStories(), listSharedFolder(folder.id)]);
  const inside = folder.trail.length > 1;

  return (
    <PageShell>
      <AdminBar stories={stories} back={inside} inAdminFolders readOnly={readOnly} />
      <header className="mt-2 text-center">
        <h1 className="title text-[clamp(2.2rem,6vw,3.5rem)] leading-[1.2]">Project Files</h1>
        <p className="mt-1 text-base">Shared with all admins</p>
      </header>

      <main className="mx-auto mt-6 w-full max-w-4xl">
        <ProjectFiles
          key={folder.id}
          folderId={folder.id}
          trail={folder.trail}
          entries={entries}
          readOnly={readOnly}
        />
      </main>
    </PageShell>
  );
}
