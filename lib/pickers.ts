/* Browser-only wrappers around the Google Picker and Dropbox Chooser. */

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    gapi?: any;
    google?: any;
    Dropbox?: any;
  }
}

const loaded = new Map<string, Promise<void>>();

function loadScript(src: string, attrs: Record<string, string> = {}): Promise<void> {
  const cached = loaded.get(src);
  if (cached) return cached;
  const p = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
    s.onload = () => resolve();
    s.onerror = () => {
      loaded.delete(src);
      reject(new Error(`Could not load ${src}`));
    };
    document.head.appendChild(s);
  });
  loaded.set(src, p);
  return p;
}

export const googleConfigured = Boolean(
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID &&
    process.env.NEXT_PUBLIC_GOOGLE_API_KEY &&
    process.env.NEXT_PUBLIC_GOOGLE_APP_ID,
);
export const dropboxConfigured = Boolean(process.env.NEXT_PUBLIC_DROPBOX_APP_KEY);

/*
 * A pop-up only opens if it is called straight from the click. Waiting for a
 * script to download first gets it blocked, so the scripts are loaded in advance
 * (preloadPickers) and a click that comes too early is asked to try again.
 */

const STILL_LOADING = "It is still getting ready. Click again in a moment.";
let googleReady = false;
let dropboxReady = false;

function loadGoogle(): Promise<void> {
  return Promise.all([
    loadScript("https://apis.google.com/js/api.js"),
    loadScript("https://accounts.google.com/gsi/client"),
  ])
    .then(() => new Promise<void>((resolve) => window.gapi.load("picker", () => resolve())))
    .then(() => {
      googleReady = true;
    });
}

function loadDropbox(): Promise<void> {
  return loadScript("https://www.dropbox.com/static/api/2/dropins.js", {
    id: "dropboxjs",
    "data-app-key": process.env.NEXT_PUBLIC_DROPBOX_APP_KEY ?? "",
  }).then(() => {
    dropboxReady = true;
  });
}

/** Loads whatever is set up, quietly, so the first click works. */
export function preloadPickers(): void {
  if (googleConfigured) loadGoogle().catch(() => {});
  if (dropboxConfigured) loadDropbox().catch(() => {});
}

/* ---------- Google Drive ---------- */

export type PickedDriveFile = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
  /** OAuth token to read the picked file straight from Drive in the browser. */
  token: string;
};

function getGoogleToken(): Promise<string> {
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
      // drive.file only grants access to the files the user picks.
      scope: "https://www.googleapis.com/auth/drive.file",
      callback: (resp: any) =>
        resp.access_token
          ? resolve(resp.access_token)
          : reject(new Error(resp.error_description ?? "Google access was not granted")),
      error_callback: (err: any) =>
        reject(
          new Error(
            err?.type === "popup_closed"
              ? "cancelled"
              : err?.type === "popup_failed_to_open"
                ? "Your browser blocked the Google window. Allow pop-ups for this site and try again."
                : "Google sign-in failed",
          ),
        ),
    });
    client.requestAccessToken();
  });
}

export function pickFromGoogleDrive(): Promise<PickedDriveFile[]> {
  if (!googleReady) {
    return loadGoogle().then(() => Promise.reject(new Error(STILL_LOADING)));
  }
  // Nothing before this waits, so the sign-in window opens straight from the click.
  return getGoogleToken().then(showGooglePicker);
}

function showGooglePicker(token: string): Promise<PickedDriveFile[]> {
  return new Promise((resolve) => {
    const g = window.google.picker;
    // One entry in the Picker's list on the left. Folders open, and only files can be picked.
    const entry = (label: string, narrow: (view: any) => void = () => {}) => {
      const view = new g.DocsView(g.ViewId.DOCS)
        .setIncludeFolders(true)
        .setSelectFolderEnabled(false)
        .setMode(g.DocsViewMode.LIST);
      narrow(view);
      view.setLabel?.(label);
      return view;
    };
    const picker = new g.PickerBuilder()
      .setOAuthToken(token)
      .setDeveloperKey(process.env.NEXT_PUBLIC_GOOGLE_API_KEY)
      .setAppId(process.env.NEXT_PUBLIC_GOOGLE_APP_ID)
      // My Drive opens at the top, so its folders can be followed down.
      .addView(entry("My Drive", (view) => view.setParent("root")))
      .addView(entry("Shared with me", (view) => view.setOwnedByMe(false)))
      .addView(entry("Shared drives", (view) => view.setEnableDrives(true)))
      .addView(entry("Starred", (view) => view.setStarred(true)))
      .addView(entry("All files"))
      .enableFeature(g.Feature.MULTISELECT_ENABLED)
      .enableFeature(g.Feature.SUPPORT_DRIVES)
      .setCallback((data: any) => {
        if (data.action === g.Action.PICKED) {
          resolve(
            (data.docs as any[]).map((d) => ({
              id: d.id,
              name: d.name,
              mimeType: d.mimeType,
              sizeBytes: d.sizeBytes ? Number(d.sizeBytes) : undefined,
              token,
            })),
          );
        } else if (data.action === g.Action.CANCEL) {
          resolve([]);
        }
      })
      .build();
    picker.setVisible(true);
  });
}

const GOOGLE_NATIVE_EXPORT = "application/pdf";

/** Download a picked Drive file (exports Google Docs/Sheets/Slides as PDF). */
export async function downloadDriveFile(
  file: PickedDriveFile,
  signal: AbortSignal,
): Promise<{ blob: Blob; name: string }> {
  const native = file.mimeType.startsWith("application/vnd.google-apps.");
  const url = native
    ? `https://www.googleapis.com/drive/v3/files/${file.id}/export?mimeType=${encodeURIComponent(GOOGLE_NATIVE_EXPORT)}`
    : `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media&supportsAllDrives=true`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${file.token}` },
    signal,
  });
  if (!res.ok) throw new Error(`Could not read from Google Drive (${res.status})`);
  const blob = await res.blob();
  const name = native && !file.name.toLowerCase().endsWith(".pdf") ? `${file.name}.pdf` : file.name;
  return { blob, name };
}

/* ---------- Dropbox ---------- */

export type PickedDropboxFile = { name: string; link: string; bytes: number };

export function pickFromDropbox(): Promise<PickedDropboxFile[]> {
  if (!dropboxReady) {
    return loadDropbox().then(() => Promise.reject(new Error(STILL_LOADING)));
  }
  return new Promise((resolve) => {
    window.Dropbox.choose({
      linkType: "direct",
      multiselect: true,
      success: (files: any[]) =>
        resolve(files.map((f) => ({ name: f.name, link: f.link, bytes: f.bytes }))),
      cancel: () => resolve([]),
    });
  });
}
