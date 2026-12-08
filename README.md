# MemoryBank

A single-page upload site. People sign in with Google, then drag and drop (or pick from phone, computer, Google Drive or Dropbox) photos, videos and files. Everything is stored in one Google Drive, in a folder named **First Last** for each person.

- Next.js (App Router) + Tailwind, hosted on Vercel
- Sign in with Google via Auth.js (gives us the first and last name for the folder)
- Google Drive is the only data store. There is no separate database.
- Uploads go from the browser straight to Drive (resumable upload), so large videos work despite Vercel's request-size limit.

## How storage works

```
MemoryBank Users/            <- root folder (DRIVE_ROOT_FOLDER_ID), owned by the "owner" Google account
  Jane Smith/                <- created on that person's first login
  Jane Smith (2)/            <- a different person with the same name
```

A folder is matched to a person by their email (stored in the folder's Drive `appProperties`), so renaming the folder in Drive is safe.

Every API route checks the signed-in session and only ever writes to that user's own folder.

## Setup

### 1. Google Cloud (one project, about 10 minutes)

1. Create a project at <https://console.cloud.google.com/>. Note the **project number** (Dashboard) for `NEXT_PUBLIC_GOOGLE_APP_ID`.
2. **APIs & Services > Library**: enable **Google Drive API** and **Google Picker API**.
3. **OAuth consent screen**: External, add your own email as a test user (publish later, see "Going live").
   Scope used: `.../auth/drive.file` plus basic sign-in (`openid email profile`).
4. **Credentials > Create credentials > OAuth client ID > Web application**:
   - Authorized JavaScript origins: `http://localhost:3000`, `https://memorybank.zia.works`
   - Authorized redirect URIs:
     - `http://localhost:3000/api/auth/callback/google`
     - `https://memorybank.zia.works/api/auth/callback/google`
     - `http://localhost:53682/callback` (only for the one-time owner script)
   - Copy the client ID and secret.
5. **Credentials > Create credentials > API key**. Restrict it to the Picker API and to the HTTP referrers `localhost:3000` and `memorybank.zia.works`.

### 2. Dropbox (optional)

Create an app at <https://www.dropbox.com/developers/apps> (Scoped access, App folder or Full Dropbox). Under **Chooser / Saver domains** add `localhost:3000` and `memorybank.zia.works`. Copy the **App key**.

### 3. Local environment

```bash
cp .env.example .env.local
npx auth secret            # or: openssl rand -base64 32  -> AUTH_SECRET
# fill in AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET and the NEXT_PUBLIC_* values
```

### 4. Authorize the owner Drive (one time)

The owner is the Google account whose Drive will hold all files (for example the Gmail you want to use).

```bash
node --env-file=.env.local scripts/get-refresh-token.mjs
```

Open the printed URL, sign in as the owner account, and approve. The script creates the **MemoryBank Users** folder and prints `DRIVE_OWNER_REFRESH_TOKEN` and `DRIVE_ROOT_FOLDER_ID`. Add both to `.env.local`.

Because the scope is `drive.file`, the app can only see files and folders it created itself.

### 5. Run it

```bash
npm install
npm run dev     # http://localhost:3000
```

## Deploy on Vercel with memorybank.zia.works

1. Push to GitHub (`https://github.com/ziaworks/memorybank`).
2. In Vercel: **Add New > Project**, import the repo, and add every variable from `.env.example` (Production and Preview). Deploy.
3. In the Vercel project: **Settings > Domains > Add** `memorybank.zia.works`.
4. In Squarespace: **Domains > zia.works > DNS Settings > Add record**:

   | Type  | Host         | Data                   |
   | ----- | ------------ | ---------------------- |
   | CNAME | `memorybank` | `cname.vercel-dns.com` |

   (Use the exact value Vercel shows on the Domains screen if it differs.) Verification and HTTPS usually finish within minutes.
5. Make sure `https://memorybank.zia.works` is in the OAuth client's origins and redirect URIs (step 1.4) and the Dropbox domain list (step 2).

## Going live

While the OAuth consent screen is in **Testing**, only listed test users can sign in. To open it to anyone, publish the app. Because the scopes used are non-sensitive (`drive.file`, basic profile), Google normally approves publishing without a full security review. Until then people may see an "unverified app" warning.

## Limits and notes

- Total storage is the owner account's Drive quota (15 GB free, more with Google One / Workspace).
- Max 5 GB per file. Dropping whole folders is not supported yet; drop the files inside.
- Google Docs/Sheets/Slides picked from Drive are saved as PDF.
- Dropbox files are copied server-side. Very large Dropbox files (many GB) may exceed the 300 s function limit; upload those from the device instead.
- Look and feel follows page 4 of the Shutterfly deck: cream page (`#F7F6EF`) in a thick orange frame (`#F17336`), bold-italic Lora headlines, burnt-orange table-header bars (`#E2623A`) with dark olive borders. All colors are CSS variables at the top of `app/globals.css`.
