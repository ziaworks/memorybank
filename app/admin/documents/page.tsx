import AdminBar from "@/components/AdminBar";
import PageShell from "@/components/PageShell";
import SharedDocuments from "@/components/SharedDocuments";
import { redirect } from "next/navigation";
import { addedAdmins, builtInAdmins, requireStaffPage } from "@/lib/admin";
import { listSharedDocs, shareDocs, type Sharing } from "@/lib/docs";
import { ensureSharedDocs, findSharedDocs, listStories } from "@/lib/drive";
import { findSpreadsheetId, listUserRows } from "@/lib/sheet";

export const dynamic = "force-dynamic";

export const metadata = { title: "Shared Documents | MemoryBank" };

/** Documents every admin can open in Google and edit together. */
export default async function DocumentsPage() {
  const { email: me, readOnly } = await requireStaffPage();
  // A viewer's visit makes nothing and shares nothing.
  const folderId = readOnly ? await findSharedDocs() : await ensureSharedDocs();
  if (!folderId) redirect("/");

  const admins = [...builtInAdmins()];
  let sharing: Sharing | null = null;
  if (!readOnly) {
    try {
      admins.push(...addedAdmins(await listUserRows()));
      // Also covers admins who were added before this page existed.
      sharing = await shareDocs(admins);
    } catch (err) {
      console.error("[admin/documents] could not check who can edit", err);
    }
  }
  const [stories, docs, userDatabase] = await Promise.all([
    listStories(),
    listSharedDocs(folderId),
    findSpreadsheetId().catch(() => null),
  ]);

  return (
    <PageShell>
      <AdminBar stories={stories} readOnly={readOnly} />
      <header className="mt-2 text-center">
        <h1 className="title text-[clamp(2.2rem,6vw,3.5rem)] leading-[1.2]">Shared Documents</h1>
        <p className="mt-1 text-base">{readOnly ? "View only" : "Edited together by all admins"}</p>
      </header>

      <main className="mx-auto mt-6 w-full max-w-4xl space-y-4">
        <SharedDocuments
          folderId={folderId}
          // Google's own links open the editor, so a viewer is never sent them.
          docs={readOnly ? docs.map((d) => ({ ...d, url: "" })) : docs}
          email={me}
          lockedId={userDatabase}
          readOnly={readOnly}
        />

        <div className="space-y-2 text-center text-sm [overflow-wrap:anywhere]">
          {!readOnly && !sharing && (
            <p role="alert" className="text-danger">
              We could not check who can edit these. Reload the page to try again.
            </p>
          )}
          {sharing && sharing.failed.length > 0 && (
            <p role="alert" className="text-danger">
              Google would not share these with {sharing.failed.join(", ")}. They need a Google
              account for that email.
            </p>
          )}
          {sharing && (
            <p className="text-ink/70">
              Can edit in Google Drive:{" "}
              {sharing.editors
                .map((e) => (admins.includes(e) ? e : `${e} (not an admin)`))
                .join(", ")}
            </p>
          )}
        </div>
      </main>
    </PageShell>
  );
}
