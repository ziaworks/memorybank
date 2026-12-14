"use client";

import { useEffect, useRef, useState } from "react";
import { messageOf, postJson, primaryButton, smallButton } from "@/components/ui";

/**
 * Asks before removing someone, and says plainly that nothing in Google Drive is
 * deleted.
 */
export default function RemoveUserDialog({
  email,
  name,
  onCancel,
  onRemoved,
}: {
  email: string;
  name: string;
  onCancel: () => void;
  onRemoved: (warning?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  async function remove() {
    setError(null);
    setSaving(true);
    try {
      const r = await postJson("/api/admin/remove", { email });
      onRemoved([r.sheetWarning, r.docsNote].filter(Boolean).join(" ") || undefined);
    } catch (err) {
      setError(messageOf(err));
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="remove-user-heading"
      aria-describedby="remove-user-text"
      onClose={onCancel}
      onCancel={(e) => saving && e.preventDefault()}
      className="panel m-auto max-h-[calc(100dvh-2rem)] w-[min(26rem,calc(100%-1rem))] max-w-none text-ink backdrop:bg-ink/60"
    >
      <h2 id="remove-user-heading" className="panel-head font-medium">
        Remove user
      </h2>
      <div className="px-4 py-5 text-center sm:px-6">
        <div id="remove-user-text" className="space-y-3 text-base leading-relaxed">
          <p className="[overflow-wrap:anywhere]">
            <strong>{name}</strong> will no longer have access to MemoryBank.
          </p>
          <p>
            <strong>Their data is not being deleted.</strong> If you want to delete it, you have to
            do that manually inside Google Drive.
          </p>
        </div>
        {error && (
          <p role="alert" className="mt-3 border-2 border-danger px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            autoFocus
            onClick={() => dialog.current?.close()}
            disabled={saving}
            className={`${smallButton} min-h-12! text-base!`}
          >
            Cancel
          </button>
          <button type="button" onClick={remove} disabled={saving} className={primaryButton}>
            {saving ? "Removing…" : "Continue"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
