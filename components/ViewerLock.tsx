"use client";

import { useEffect, useRef } from "react";
import { primaryButton } from "@/components/ui";

const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes("Files"));

/**
 * On the page only while a viewer is looking. Anything marked `data-edit`, and
 * any file dropped in, opens a message instead of doing what it does for an
 * admin. This is the friendly part: the server refuses viewers' changes itself.
 */
export default function ViewerLock({
  allowDrops = false,
}: {
  /** On their own MemoryBank, where dropping files in is theirs to do. */
  allowDrops?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const refuse = (e: Event) => {
      e.preventDefault();
      // Stops it before React or a link acts on it.
      e.stopImmediatePropagation();
      if (dialog.current && !dialog.current.open) dialog.current.showModal();
    };
    const marked = (e: Event) => e.target instanceof Element && e.target.closest("[data-edit]");
    const click = (e: MouseEvent) => {
      if (marked(e)) refuse(e);
    };
    const key = (e: KeyboardEvent) => {
      if ((e.key === "Enter" || e.key === " ") && marked(e)) refuse(e);
    };
    const dragOver = (e: DragEvent) => {
      if (allowDrops || !hasFiles(e)) return;
      // Without this the browser would open the file instead of dropping it.
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const drop = (e: DragEvent) => {
      if (!allowDrops && hasFiles(e)) refuse(e);
    };
    // On the window, capturing, so these run ahead of everything on the page.
    window.addEventListener("click", click, true);
    window.addEventListener("auxclick", click, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("dragover", dragOver, true);
    window.addEventListener("drop", drop, true);
    return () => {
      window.removeEventListener("click", click, true);
      window.removeEventListener("auxclick", click, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("dragover", dragOver, true);
      window.removeEventListener("drop", drop, true);
    };
  }, [allowDrops]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="viewer-lock-text"
      className="panel m-auto w-[min(24rem,calc(100%-1rem))] max-w-none text-ink backdrop:bg-ink/60"
    >
      <div className="space-y-5 px-5 py-6 text-center">
        <div id="viewer-lock-text" className="space-y-3 text-base leading-relaxed">
          <p>Your permissions do not allow you to make this change.</p>
          <p>Please contact an administrator</p>
        </div>
        <button type="button" autoFocus onClick={() => dialog.current?.close()} className={primaryButton}>
          Close
        </button>
      </div>
    </dialog>
  );
}
