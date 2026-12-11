import Link from "next/link";
import { redirect } from "next/navigation";
import FileBrowser from "@/components/FileBrowser";
import PageShell from "@/components/PageShell";
import { focusRing } from "@/components/ui";
import { listUserFiles } from "@/lib/drive";
import { findVisibleFriend } from "@/lib/friends";

export const dynamic = "force-dynamic";

export const metadata = { title: "Friends and Family | MemoryBank" };

/** The MemoryBank of someone you invited: look and download only. */
export default async function FriendPage({ params }: { params: Promise<{ folderId: string }> }) {
  const { folderId } = await params;
  const friend = await findVisibleFriend(folderId);
  if (!friend) redirect("/");
  const files = await listUserFiles(folderId);
  const name = `${friend.firstName} ${friend.lastName}`.trim();

  return (
    <PageShell>
      <div className="flex">
        <Link href="/" className={`label flex min-h-11 items-center hover:underline ${focusRing}`}>
          ‹ Your MemoryBank
        </Link>
      </div>
      <header className="mt-2 text-center [overflow-wrap:anywhere]">
        <h1 className="title text-[clamp(2rem,6vw,3.5rem)] leading-[1.2]">
          {name ? `${name}’s MemoryBank` : friend.folderName}
        </h1>
      </header>

      <main className="mt-6 sm:mt-8">
        <section className="panel" aria-labelledby="files-heading">
          <h2 id="files-heading" className="panel-head font-medium">
            Files ({files.length})
          </h2>
          <div className="p-3 sm:p-5">
            <FileBrowser filesUrl={`/api/friends/${folderId}/files`} files={files} />
          </div>
        </section>
      </main>
    </PageShell>
  );
}
