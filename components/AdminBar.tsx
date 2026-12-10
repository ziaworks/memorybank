"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import AddUserDialog, { type StoryOption } from "@/components/AddUserDialog";
import { focusRing } from "@/components/ui";
import { signOutAction } from "@/lib/actions";

const item = `label flex min-h-12 w-full items-center px-4 text-left hover:bg-tint focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-ink`;

/** The top of every admin screen: a way back, and the menu. */
export default function AdminBar({
  stories,
  back = false,
}: {
  stories: StoryOption[];
  back?: boolean;
}) {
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
        <Link href="/" className={`label flex min-h-11 items-center hover:underline ${focusRing}`}>
          ‹ All stories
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
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setAdding(true);
              }}
              className={item}
            >
              Add new user
            </button>
            <Link href="/portal" onClick={() => setOpen(false)} className={item}>
              Access my portal
            </Link>
            <form action={signOutAction}>
              <button type="submit" className={item}>
                Sign out
              </button>
            </form>
          </nav>
        )}
      </div>
      {adding && <AddUserDialog stories={stories} onClose={() => setAdding(false)} />}
    </div>
  );
}
