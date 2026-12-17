import { redirect } from "next/navigation";
import { auth } from "@/auth";
import Portal from "@/components/Portal";
import { requireStaffPage } from "@/lib/admin";

export const dynamic = "force-dynamic";

export const metadata = { title: "My MemoryBank" };

/** An admin's or a viewer's own MemoryBank. For users it is the home page. */
export default async function PortalPage() {
  const { readOnly } = await requireStaffPage();
  const session = await auth();
  if (!session) redirect("/login");
  return <Portal session={session} staff={readOnly ? "Viewer" : "Admin"} />;
}
