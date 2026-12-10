import { redirect } from "next/navigation";
import { auth } from "@/auth";
import AdminHome from "@/components/AdminHome";
import Portal from "@/components/Portal";
import { isAdminEmail } from "@/lib/admin";
import { isAuthConfigured } from "@/lib/config";

export const dynamic = "force-dynamic";

/** Admins land on the Stories; everyone else lands on their upload portal. */
export default async function Home() {
  if (!isAuthConfigured()) redirect("/login");
  const session = await auth();
  if (!session?.user?.email) redirect("/login");

  return (await isAdminEmail(session.user.email)) ? (
    <AdminHome me={session.user.email.toLowerCase()} />
  ) : (
    <Portal session={session} />
  );
}
