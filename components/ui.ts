/** Styles and a request helper shared by the admin screens. */

export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink";

export const field = `min-h-11 w-full border-2 border-orange bg-cream px-3 py-2 text-base text-ink placeholder:text-ink/45 ${focusRing}`;

export const primaryButton = `flex min-h-12 w-full items-center justify-center border-2 border-brown bg-orange-deep px-5 py-3 text-base font-semibold text-ink transition hover:bg-orange disabled:cursor-wait disabled:opacity-60 ${focusRing}`;

export const smallButton = `min-h-10 min-w-10 border-2 border-orange px-3 text-sm font-bold text-orange-ink transition enabled:hover:bg-tint disabled:cursor-not-allowed disabled:opacity-45 ${focusRing}`;

export async function postJson(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    sheetWarning?: string;
    folderName?: string;
    storyName?: string;
    folderId?: string;
    emailed?: boolean;
    signInUrl?: string;
    docsNote?: string;
    url?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}

export const messageOf = (err: unknown) =>
  err instanceof Error ? err.message : "Something went wrong. Please try again.";
