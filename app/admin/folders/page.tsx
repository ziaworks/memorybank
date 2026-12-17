import { redirect } from "next/navigation";
import AdminWorkspace from "@/components/AdminWorkspace";
import { requireStaffPage } from "@/lib/admin";
import { ensureAdminFolder, listStories } from "@/lib/drive";

export const dynamic = "force-dynamic";

export const metadata = { title: "Admin Folder | MemoryBank" };

/** The one space all admins share, kept off the home page. */
export default async function AdminFolderPage() {
  const { readOnly } = await requireStaffPage();
  // Only an admin's visit makes the folder when it is missing.
  const folder = readOnly
    ? (await listStories()).find((s) => s.adminProject)
    : await ensureAdminFolder();
  if (!folder) redirect("/");
  const { id, name } = folder;
  return <AdminWorkspace folder={{ id, trail: [{ id, name }] }} readOnly={readOnly} />;
}
