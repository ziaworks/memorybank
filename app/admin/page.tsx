import { redirect } from "next/navigation";

/** The admin page is now the admin's home page. Old links still work. */
export default function AdminPage() {
  redirect("/");
}
