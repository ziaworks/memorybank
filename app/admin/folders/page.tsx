import AdminHome from "@/components/AdminHome";
import { requireAdminPage } from "@/lib/admin";

export const dynamic = "force-dynamic";

export const metadata = { title: "Admin Folders | MemoryBank" };

/** The admins' own project folders, kept off the home page. */
export default async function AdminFoldersPage() {
  await requireAdminPage();
  return <AdminHome adminFolders />;
}
