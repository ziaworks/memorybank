import { redirect } from "next/navigation";
import AdminBar from "@/components/AdminBar";
import PageShell from "@/components/PageShell";
import ProjectFiles from "@/components/ProjectFiles";
import { requireAdminPage } from "@/lib/admin";
import { findSharedFolder, listSharedFolder, listStories } from "@/lib/drive";

export const dynamic = "force-dynamic";

export const metadata = { title: "Project Files | MemoryBank" };

/** An admin project folder, or a folder inside one: any admin can work in it. */
export default async function AdminFolderPage({
  params,
}: {
  params: Promise<{ folderId: string }>;
}) {
  await requireAdminPage();
  const { folderId } = await params;
  const folder = await findSharedFolder(folderId);
  if (!folder) redirect("/admin/folders");
  const [stories, entries] = await Promise.all([listStories(), listSharedFolder(folder.id)]);

  return (
    <PageShell>
      <AdminBar stories={stories} back inAdminFolders />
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
        />
      </main>
    </PageShell>
  );
}
