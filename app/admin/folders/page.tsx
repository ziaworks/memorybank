import AdminWorkspace from "@/components/AdminWorkspace";
import { requireAdminPage } from "@/lib/admin";
import { ensureAdminFolder } from "@/lib/drive";

export const dynamic = "force-dynamic";

export const metadata = { title: "Admin Folder | MemoryBank" };

/** The one space all admins share, kept off the home page. */
export default async function AdminFolderPage() {
  await requireAdminPage();
  const { id, name } = await ensureAdminFolder();
  return <AdminWorkspace folder={{ id, trail: [{ id, name }] }} />;
}
