import type { Session } from "next-auth";
import AdminBar from "@/components/AdminBar";
import FriendsAndFamily from "@/components/FriendsAndFamily";
import Headline from "@/components/Headline";
import PageShell, { navButton } from "@/components/PageShell";
import SignupDialog from "@/components/SignupDialog";
import UploadPanel from "@/components/UploadPanel";
import { signOutAction } from "@/lib/actions";
import { isDriveConfigured, listStories, type Story } from "@/lib/drive";
import { familyOf, type Family } from "@/lib/friends";
import { getUserContext } from "@/lib/session";
import { ensureOwnMemoryBank, signupName } from "@/lib/signup";
import { findUserRow } from "@/lib/sheet";

/** Where someone adds their own memories. Admins and viewers reach it from their menu. */
export default async function Portal({
  session,
  staff,
}: {
  session: Session;
  /** Set when it is an admin's or a viewer's own, rather than a user's. */
  staff?: "Admin" | "Viewer";
}) {
  let hasFolder = false;
  let notAssigned = false;
  // Set when they still have to sign up: the name the form starts with.
  let signup: { firstName: string; lastName: string } | null = null;
  let setupError: string | null = null;
  // The first name on file, which wins over whatever was typed to sign in.
  let nameOnFile = "";
  let stories: Story[] = [];
  // Users, not admins, can invite their friends and family.
  let family: Family | null = null;

  if (!isDriveConfigured()) {
    setupError = "Storage is not configured yet. Add the Drive environment variables (see README).";
  } else {
    try {
      if (staff) stories = await listStories();
      const ctx = await getUserContext();
      if (ctx.status !== "signed_out") {
        nameOnFile = ((await findUserRow(ctx.email).catch(() => null))?.["First Name"] ?? "").trim();
      }
      if (ctx.status === "ok") {
        hasFolder = true;
        if (!staff) {
          // Uploading still works if this part can't be loaded.
          family = await familyOf(ctx.folder.id).catch((err) => {
            console.error("[portal] could not load friends and family", err);
            return null;
          });
        }
      } else if (ctx.status === "needs_signup") signup = await signupName(ctx.email, session.user);
      else if (ctx.status === "not_assigned") {
        // An admin or viewer who has signed but has no folder gets one now.
        if (staff) {
          const name = await signupName(ctx.email, session.user);
          await ensureOwnMemoryBank({ email: ctx.email, ...name }, staff);
          hasFolder = true;
        } else {
          notAssigned = true;
        }
      }
    } catch (err) {
      console.error("[portal] could not look up folder", err);
      setupError = "We could not reach Google Drive. Please try again in a moment.";
    }
  }

  // Don't rely on the session typing: leave the name out instead of printing "undefined".
  const firstName =
    nameOnFile ||
    (typeof session.user.firstName === "string" ? session.user.firstName.trim() : "");

  return (
    <PageShell>
      {staff && <AdminBar stories={stories} back readOnly={staff === "Viewer"} ownMemoryBank />}
      <header className="flex flex-col items-center text-center">
        <div className={`w-full ${staff ? "mt-5" : ""}`}>
          <Headline size="page" />
        </div>
        <p className="mt-3 max-w-2xl text-balance text-base leading-relaxed [overflow-wrap:anywhere] sm:text-lg">
          {firstName ? (
            <>
              Welcome, <strong>{firstName}</strong>!
            </>
          ) : (
            "Welcome!"
          )}{" "}
          {hasFolder &&
            "Add the photos, videos and files that matter to you. Everything lands safely in your own private MemoryBank."}
        </p>
        {family?.seenBy && (
          <p className="mt-2 text-sm text-ink/75">
            {family.seenBy} invited you, and can see what you add.
          </p>
        )}
      </header>

      <main className="mt-6 sm:mt-8">
        {setupError ? (
          <div role="alert" className="panel mx-auto max-w-xl p-6 text-center text-danger">
            {setupError}
          </div>
        ) : signup ? (
          <SignupDialog
            email={session.user.email}
            firstName={signup.firstName}
            lastName={signup.lastName}
            signOutAction={signOutAction}
            backHref={staff ? "/" : undefined}
          />
        ) : notAssigned ? (
          <section className="panel mx-auto max-w-xl">
            <h2 className="panel-head font-medium">Almost there</h2>
            <div className="space-y-3 p-5 text-center text-base leading-relaxed [overflow-wrap:anywhere] sm:p-6">
              <p>
                Your account (<strong>{session.user.email}</strong>) has not been set up with a
                MemoryBank yet, so uploading is turned off.
              </p>
              <p>Please contact the MemoryBank team and ask them to assign this email.</p>
            </div>
          </section>
        ) : (
          <UploadPanel
            below={
              family && <FriendsAndFamily ownerName={family.ownerName} friends={family.friends} />
            }
          />
        )}
      </main>

      {!staff && (
        <form action={signOutAction} className="mt-8 flex justify-center">
          <button type="submit" className={navButton}>
            Sign Out
          </button>
        </form>
      )}
    </PageShell>
  );
}
