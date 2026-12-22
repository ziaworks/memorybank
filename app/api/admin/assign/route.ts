import { sameEmail } from "@/lib/email";
import { NextResponse } from "next/server";
import { addedViewers, clearAdminCache, isAdminEmail, requireAdmin } from "@/lib/admin";
import {
  AssignError,
  assignUser,
  ensureAdminFolder,
  ensurePersonStory,
  findUserFolder,
} from "@/lib/drive";
import { shareDocs } from "@/lib/docs";
import { siteOrigin } from "@/lib/emailLink";
import { findUserRow, upsertUserRow } from "@/lib/sheet";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Adds a person or moves them to another Story. `role` is "user", "admin" or
 * "viewer"; leave it out to keep what they are. A `storyId` of "new" makes them
 * a folder of their own. An admin does not need a Story: they go in the Admin
 * Folder. A viewer gets no folder here: they make their own.
 */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  try {
    const body = (await req.json()) as {
      firstName?: string;
      lastName?: string;
      email?: string;
      storyId?: string;
      role?: string;
      /** The admin has said they are sure they want a brand-new MemoryBank made. */
      confirmNew?: boolean;
    };
    const firstName = (body.firstName ?? "").trim();
    const lastName = (body.lastName ?? "").trim();
    const email = (body.email ?? "").trim().toLowerCase();
    const storyId = (body.storyId ?? "").trim();
    const role =
      body.role === "admin"
        ? "Admin"
        : body.role === "viewer"
          ? "Viewer"
          : body.role === "user"
            ? "User"
            : undefined;

    if (!firstName || !lastName) {
      return NextResponse.json({ error: "Enter a first and last name." }, { status: 400 });
    }
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    if (!storyId && role !== "Admin" && role !== "Viewer") {
      return NextResponse.json({ error: "Choose a Story folder." }, { status: 400 });
    }
    if ((role === "User" || role === "Viewer") && sameEmail(email, admin)) {
      return NextResponse.json(
        { error: "You can't remove your own admin access." },
        { status: 400 },
      );
    }

    // Admins are only ever added new. Someone who is already a user stays one.
    if (role === "Admin" && !(await isAdminEmail(email))) {
      const [folder, row] = await Promise.all([
        findUserFolder(email, { fresh: true }),
        findUserRow(email),
      ]);
      if (folder || row?.Status === "Active") {
        return NextResponse.json(
          {
            error:
              "They’re already a user. To make them an admin, remove them first, then add them again as an admin.",
          },
          { status: 400 },
        );
      }
    }

    if (role === "Viewer") {
      // Like admins, viewers are only ever added new.
      const [folder, row, alreadyAdmin] = await Promise.all([
        findUserFolder(email, { fresh: true }),
        findUserRow(email),
        isAdminEmail(email),
      ]);
      const isViewer = row ? addedViewers([row]).length > 0 : false;
      if (alreadyAdmin || (!isViewer && (folder || row?.Status === "Active"))) {
        return NextResponse.json(
          {
            error: `They’re already ${alreadyAdmin ? "an admin" : "a user"}. To make them a viewer, remove them first, then add them again as a viewer.`,
          },
          { status: 400 },
        );
      }
      await upsertUserRow({
        firstName,
        lastName,
        email,
        ...(folder ? {} : { story: "", folder: "" }),
        status: "Active",
        role,
        updatedBy: admin,
      });
      clearAdminCache();
      return NextResponse.json({ ok: true, signInUrl: `${siteOrigin(req.headers.get("host"))}/login` });
    }
    const existing = await findUserRow(email);
    // A viewer's own MemoryBank can be moved, which names no role.
    const moving = !role && storyId !== "new" && Boolean(await findUserFolder(email, { fresh: true }));
    if (existing && addedViewers([existing]).length > 0 && !moving) {
      return NextResponse.json(
        {
          error: `They’re a viewer. To make them ${role === "Admin" ? "an admin" : "a user"}, remove them first, then add them again.`,
        },
        { status: 400 },
      );
    }

    const who = { email, firstName, lastName };
    const shared = role === "Admin" ? await ensureAdminFolder() : null;
    let result: Awaited<ReturnType<typeof assignUser>> | null = null;
    if (storyId === "new") {
      // Someone who already has a folder stays where they are.
      const current = await findUserFolder(email, { fresh: true });
      // A new MemoryBank is not made by accident: the admin has to confirm it.
      if (!current && body.confirmNew !== true) {
        return NextResponse.json(
          { error: "Making a new MemoryBank needs your confirmation. Please try again." },
          { status: 409 },
        );
      }
      const own = current ? undefined : await ensurePersonStory(who);
      result = await assignUser(who, current?.storyId ?? own!.id, own);
    } else if (storyId) {
      result = await assignUser(who, storyId);
    }
    // With no Story chosen, an admin who has no folder yet gets one in the Admin Folder.
    if (!result && shared && !(await findUserFolder(email, { fresh: true }))) {
      result = await assignUser(who, shared.id, shared);
    }

    let sheetWarning: string | undefined;
    try {
      await upsertUserRow({
        firstName,
        lastName,
        email,
        story: result?.story.name,
        folder: result?.folderName,
        status: "Active",
        role,
        updatedBy: admin,
      });
    } catch (err) {
      console.error("[admin/assign] sheet update failed", err);
      // Admin access lives in the sheet, so that part has failed outright.
      if (role === "Admin") {
        return NextResponse.json({ error: "Could not save admin access." }, { status: 500 });
      }
      sheetWarning = "Saved, but the MemoryBank_User_Database sheet could not be updated.";
    }
    clearAdminCache();

    // A new admin can edit the shared documents straight away.
    let docsNote: string | undefined;
    if (role === "Admin") {
      const failed = await shareDocs([email]).then(
        (sharing) => sharing.failed.length > 0,
        (err) => {
          console.error("[admin/assign] could not share documents", err);
          return true;
        },
      );
      if (failed) {
        docsNote =
          "They can’t edit Shared Documents yet: Google would not share the folder with that email.";
      }
    }

    return NextResponse.json({
      ok: true,
      folderName: result?.folderName,
      storyName: result?.story.name,
      moved: result?.moved ?? false,
      sheetWarning,
      docsNote,
      signInUrl: `${siteOrigin(req.headers.get("host"))}/login`,
    });
  } catch (err) {
    if (err instanceof AssignError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("[admin/assign]", err);
    return NextResponse.json({ error: "Could not save this person." }, { status: 500 });
  }
}
