#!/usr/bin/env node
// One-time setup: authorize the Google account that will OWN all MemoryBank
// files, then create the root "MemoryBank Users" folder in its Drive.
//
//   node --env-file=.env.local scripts/get-refresh-token.mjs
//
// Needs AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET, and this redirect URI added to
// the OAuth client:  http://localhost:53682/callback
//
// It prints DRIVE_OWNER_REFRESH_TOKEN and DRIVE_ROOT_FOLDER_ID to paste into
// .env.local and Vercel. Scope is drive.file, so the app can only touch files
// and folders it created itself.

import http from "node:http";

const PORT = 53682;
const REDIRECT = `http://localhost:${PORT}/callback`;
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const ROOT_NAME = process.env.ROOT_FOLDER_NAME || "MemoryBank Users";

const clientId = process.env.AUTH_GOOGLE_ID;
const clientSecret = process.env.AUTH_GOOGLE_SECRET;
if (!clientId || !clientSecret) {
  console.error("Set AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET (e.g. in .env.local) first.");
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

console.log("\n1. Open this URL and sign in as the Google account that should OWN the files:\n");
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

const folderRes = await fetch("https://www.googleapis.com/drive/v3/files?fields=id,name", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${tokens.access_token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ name: ROOT_NAME, mimeType: "application/vnd.google-apps.folder" }),
});
const folder = await folderRes.json();
if (!folderRes.ok) {
  console.error("Could not create the root folder:", folder);
  process.exit(1);
}

console.log(`Created Drive folder "${folder.name}".\n`);
console.log("Add these to .env.local and to Vercel (Project > Settings > Environment Variables):\n");
console.log(`DRIVE_OWNER_REFRESH_TOKEN=${tokens.refresh_token}`);
console.log(`DRIVE_ROOT_FOLDER_ID=${folder.id}\n`);
