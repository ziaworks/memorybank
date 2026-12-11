import { redirect } from "next/navigation";
import { auth } from "@/auth";
import Portal from "@/components/Portal";
import { requireAdminPage } from "@/lib/admin";

export const dynamic = "force-dynamic";

export const metadata = { title: "My MemoryBank" };

/** An admin's own MemoryBank. For everyone else it is the home page. */
export default async function PortalPage() {
  await requireAdminPage();
  const session = await auth();
  if (!session) redirect("/login");
  return <Portal session={session} admin />;
}
