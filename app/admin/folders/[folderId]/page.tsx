import { redirect } from "next/navigation";
import AdminWorkspace from "@/components/AdminWorkspace";
import { requireStaffPage } from "@/lib/admin";
import { findSharedFolder, SHARED_DOCS_NAME } from "@/lib/drive";

export const dynamic = "force-dynamic";

export const metadata = { title: "Project Files | MemoryBank" };

/** A folder inside the Admin Folder. */
export default async function SubfolderPage({
  params,
}: {
  params: Promise<{ folderId: string }>;
}) {
  const { readOnly } = await requireStaffPage();
  const { folderId } = await params;
  const folder = await findSharedFolder(folderId);
  // Shared Documents has its own page.
  if (folder?.trail[0].name === SHARED_DOCS_NAME) redirect("/admin/documents");
  // The Admin Folder itself, and anything that isn't shared, go to its page.
  if (!folder || folder.trail.length === 1) redirect("/admin/folders");
  return <AdminWorkspace folder={folder} readOnly={readOnly} />;
}
