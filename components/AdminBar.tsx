"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import AddUserDialog, { type StoryOption } from "@/components/AddUserDialog";
import ViewerLock from "@/components/ViewerLock";
import { focusRing } from "@/components/ui";
import { signOutAction } from "@/lib/actions";

const item = `label flex min-h-12 w-full items-center px-4 text-left hover:bg-tint focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-ink`;

/** The top of every admin screen: a way back, and the menu. */
export default function AdminBar({
  stories,
  back = false,
  inAdminFolders = false,
  readOnly = false,
  ownMemoryBank = false,
}: {
  stories: StoryOption[];
  back?: boolean;
  /** A viewer is looking: anything that would change something says it can't. */
  readOnly?: boolean;
  /** Looking at the Admin Folder. */
  inAdminFolders?: boolean;
  /** This is their own MemoryBank, where even a viewer can drop files in. */
  ownMemoryBank?: boolean;
}) {
  const atHome = usePathname() === "/";
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const clickAway = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("pointerdown", clickAway);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", clickAway);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div className="flex items-center justify-between gap-3">
      {back ? (
        <Link
          href={inAdminFolders ? "/admin/folders" : "/"}
          className={`label flex min-h-11 items-center hover:underline ${focusRing}`}
        >
          {inAdminFolders ? "‹ Admin Folder" : "‹ All Stories"}
        </Link>
      ) : (
        <span />
      )}
      <div ref={menu} className="relative">
        <button
          ref={toggle}
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls="admin-menu"
          aria-label="Menu"
          className={`flex h-11 w-11 items-center justify-center border-2 border-orange text-orange-ink hover:bg-tint ${open ? "bg-tint" : ""} ${focusRing}`}
        >
          <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d={open ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"} />
          </svg>
        </button>
        {open && (
          <nav
            id="admin-menu"
            aria-label="Admin menu"
            className="panel absolute right-0 top-full z-20 mt-2 w-60 divide-y-2 divide-orange/40 shadow-lg"
          >
            {!atHome && (
              <Link href="/" onClick={() => setOpen(false)} className={item}>
                Home
              </Link>
            )}
            <button
              type="button"
              data-edit
              onClick={() => {
                setOpen(false);
                setAdding(true);
              }}
              className={item}
            >
              Add New User
            </button>
            <Link href="/admin/users" onClick={() => setOpen(false)} className={item}>
              User List
            </Link>
            <Link href="/admin/documents" onClick={() => setOpen(false)} className={item}>
              Shared Documents
            </Link>
            <Link
              href={inAdminFolders ? "/" : "/admin/folders"}
              onClick={() => setOpen(false)}
              className={item}
            >
              {inAdminFolders ? "Story Folders" : "Admin Folder"}
            </Link>
            <Link href="/portal" onClick={() => setOpen(false)} className={item}>
              Access My MemoryBank
            </Link>
            <form action={signOutAction}>
              <button type="submit" className={item}>
                Sign Out
              </button>
            </form>
          </nav>
        )}
      </div>
      {adding && <AddUserDialog stories={stories} onClose={() => setAdding(false)} />}
      {readOnly && <ViewerLock allowDrops={ownMemoryBank} />}
    </div>
  );
}
