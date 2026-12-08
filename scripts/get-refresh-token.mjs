#!/usr/bin/env node
// One-time setup: authorize the Google account that OWNS (or can edit) the
// MemoryBank Drive folder, and print the refresh token the app will use.
//
//   node --env-file=.env.local scripts/get-refresh-token.mjs
//
// Needs in .env.local:
//   AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET   (OAuth client, type "Web application")
//   DRIVE_ROOT_FOLDER_ID                 (the MemoryBank folder that contains Story_1..Story_5)
// and this redirect URI added to the OAuth client:  http://localhost:53682/callback
//
// Scopes: Drive (to read the Story folders, create/move user folders and write
// files) and Sheets (to keep MemoryBank_User_Database up to date). The token is
// stored only in your environment variables.

import http from "node:http";

const PORT = 53682;
const REDIRECT = `http://localhost:${PORT}/callback`;
const SCOPE = [
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/spreadsheets",
].join(" ");

const clientId = process.env.AUTH_GOOGLE_ID;
const clientSecret = process.env.AUTH_GOOGLE_SECRET;
const rootId = process.env.DRIVE_ROOT_FOLDER_ID;
if (!clientId || !clientSecret || !rootId) {
  console.error(
    "Set AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET and DRIVE_ROOT_FOLDER_ID (e.g. in .env.local) first.",
  );
  process.exit(1);
}

const authUrl =
  "https://accounts.google.com/o/oauth2/v2/auth?" +
  new URLSearchParams({
    client_id: clientId,
    redirect_uri: REDIRECT,
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent", // forces a refresh token to be issued
  });

console.log("\n1. Open this URL and sign in as the Google account that owns/edits the MemoryBank folder:\n");
console.log(authUrl + "\n");
console.log(`2. Waiting for the redirect on ${REDIRECT} ...\n`);

const code = await new Promise((resolve, reject) => {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (url.pathname !== "/callback") {
      res.writeHead(404).end();
      return;
    }
    const err = url.searchParams.get("error");
    const c = url.searchParams.get("code");
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end(err ? `Error: ${err}` : "Authorized. You can close this tab and return to the terminal.");
    server.close();
    if (err) reject(new Error(err));
    else resolve(c);
  });
  server.listen(PORT);
});

const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: REDIRECT,
    grant_type: "authorization_code",
  }),
});
const tokens = await tokenRes.json();
if (!tokenRes.ok || !tokens.refresh_token) {
  console.error("Token exchange failed:", tokens);
  process.exit(1);
}

const auth = { Authorization: `Bearer ${tokens.access_token}` };

// Check the account can edit the root folder and show what the app will see.
const rootRes = await fetch(
  `https://www.googleapis.com/drive/v3/files/${rootId}?fields=id,name,mimeType,capabilities(canAddChildren)&supportsAllDrives=true`,
  { headers: auth },
);
const root = await rootRes.json();
if (!rootRes.ok || root.mimeType !== "application/vnd.google-apps.folder") {
  console.error(
    "This Google account cannot open DRIVE_ROOT_FOLDER_ID. Sign in as the folder owner (or an editor) and try again.",
    root,
  );
  process.exit(1);
}
if (!root.capabilities?.canAddChildren) {
  console.error(`This account can view "${root.name}" but not edit it. It needs Editor access.`);
  process.exit(1);
}

const q = encodeURIComponent(`'${rootId}' in parents and trashed=false`);
const listRes = await fetch(
  `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(name,mimeType)&orderBy=name_natural&supportsAllDrives=true&includeItemsFromAllDrives=true`,
  { headers: auth },
);
const listing = await listRes.json();
const folders = (listing.files ?? []).filter((f) => f.mimeType === "application/vnd.google-apps.folder");
const sheet = (listing.files ?? []).find((f) => f.name === "MemoryBank_User_Database");

console.log(`Connected to "${root.name}".`);
console.log(`  Story folders found: ${folders.map((f) => f.name).join(", ") || "(none)"}`);
console.log(`  User database sheet: ${sheet ? "found" : "NOT FOUND (create MemoryBank_User_Database in that folder)"}\n`);
console.log("Add this to .env.local and to Vercel (Project > Settings > Environment Variables):\n");
console.log(`DRIVE_OWNER_REFRESH_TOKEN=${tokens.refresh_token}\n`);
