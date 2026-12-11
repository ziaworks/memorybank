import { redirect } from "next/navigation";
import AdminBar from "@/components/AdminBar";
import FileBrowser from "@/components/FileBrowser";
import Headline from "@/components/Headline";
import PageShell from "@/components/PageShell";
import UploadPanel from "@/components/UploadPanel";
import { requireAdminPage } from "@/lib/admin";
import { findAdminFolder, listStories, listUserFiles } from "@/lib/drive";

export const dynamic = "force-dynamic";

export const metadata = { title: "Admin Folder | MemoryBank" };

/** One admin folder: any admin can add to it and see what is in it. */
export default async function AdminFolderPage({
  params,
}: {
  params: Promise<{ folderId: string }>;
}) {
  await requireAdminPage();
  const { folderId } = await params;
  const folder = await findAdminFolder(folderId);
  if (!folder) redirect("/admin/folders");
  const [stories, files] = await Promise.all([listStories(), listUserFiles(folder.id)]);

  return (
    <PageShell>
      <AdminBar stories={stories} back inAdminFolders />
      <header className="mt-2 text-center [overflow-wrap:anywhere]">
        <Headline size="page" />
        <p className="mt-2 text-base sm:text-lg">{folder.name} · Shared with all admins</p>
      </header>

      <main className="mt-6 sm:mt-8">
        <UploadPanel
          adminFolder={{
            id: folder.id,
            filesTitle: `Files (${files.length})`,
            files: <FileBrowser filesUrl={`/api/admin/folders/${folder.id}/files`} files={files} />,
          }}
        />
      </main>
    </PageShell>
  );
}
