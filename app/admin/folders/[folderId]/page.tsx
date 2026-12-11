import { redirect } from "next/navigation";
import AdminWorkspace from "@/components/AdminWorkspace";
import { requireAdminPage } from "@/lib/admin";
import { findSharedFolder } from "@/lib/drive";

export const dynamic = "force-dynamic";

export const metadata = { title: "Project Files | MemoryBank" };

/** A folder inside the Admin Folder. */
export default async function SubfolderPage({
  params,
}: {
  params: Promise<{ folderId: string }>;
}) {
  await requireAdminPage();
  const { folderId } = await params;
  const folder = await findSharedFolder(folderId);
  // The Admin Folder itself, and anything that isn't shared, go to its page.
  if (!folder || folder.trail.length === 1) redirect("/admin/folders");
  return <AdminWorkspace folder={folder} />;
}
