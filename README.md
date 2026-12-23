# MemoryBank

An invite-only upload site. An admin assigns each person to one of the five Story folders, then people sign in with Google and drag and drop (or pick from phone, computer, Google Drive or Dropbox) photos, videos and files. Everything is stored in the shared **MemoryBank** Google Drive folder.

- Next.js (App Router) + Tailwind, hosted on Vercel
- Sign in with Google via Auth.js
- Google Drive is the data store; the **MemoryBank_User_Database** Google Sheet keeps a readable record of assignments, on three tabs: Admin List, Viewer List and User List. There is no separate database.
- Uploads go from the browser straight to Drive (resumable upload), so large videos work despite Vercel's request-size limit.

## How it works

```
MemoryBank/                      <- DRIVE_ROOT_FOLDER_ID
  Story_1/ ... Story_5/          <- the five main directories
    Jane Smith/                  <- created when the admin assigns Jane to this Story
    Jane Smith (2)/              <- a different person with the same name
  Shared Documents/
    MemoryBank_User_Database     <- Google Sheet, updated by the admin page
```

- **Admin page (`/admin`)**: only admins can open it. `arlo@preacher.co` and `jkbarlow@gmail.com` are built in (`lib/admin.ts`); add more with the `ADMIN_EMAILS` env var. The admin enters first name, last name, sign-in email and picks 1 of the Story folders. That creates `Story_N/First Last`, and adds or updates a row in the sheet.
- **Moving someone**: pick a different Story for an assigned person (or assign the same email again). Their folder and files move with them.
- **Remove access**: the person can no longer sign in to upload. Their folder and files stay in Drive, and the sheet row is marked `Removed`.
- **Users**: sign in with the email the admin entered, using Google or the emailed link. If that email has not been assigned, they see a "not set up yet" page and cannot upload or list files.
- Access is stored on the Drive folder itself (matched by email in the folder's `appProperties`). Use the admin page rather than editing the sheet by hand; the sheet is a record, not the control.
- Sheet columns are matched by header name in row 1 (`First Name`, `Last Name`, `Email`, `Assigned Story`, `Folder`, `Status`, `Updated At`, `Updated By`). Missing headers are added on the right; other columns you add are left alone.

## Setup

### 1. Google Cloud (one project, about 10 minutes)

1. Create a project at <https://console.cloud.google.com/>. Note the **project number** (Dashboard) for `NEXT_PUBLIC_GOOGLE_APP_ID`.
2. **APIs & Services > Library**: enable **Google Drive API**, **Google Sheets API** and **Google Picker API**.
3. **OAuth consent screen**: External. Add your own email as a test user for now (see "Going live").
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

### Sign in with email (optional)

People without a Google account enter first name, last name and email, and get a sign-in link that never expires. They still need to be assigned on the admin page before they can upload. Links are sent with [Resend](https://resend.com): verify the domain `mail.zia.works` there (it gives you DNS records to add in Squarespace), create an API key with sending access, and set `RESEND_API_KEY`.

### Sign-in help

The sign-in email ends with "Click here to email support", which opens `/support`, a public page with name, email, phone and "Describe the issue" boxes. Sending it emails the request to `SUPPORT_EMAIL` (default: the first built-in admin), with a reply-to of the sender's address if they gave one. The address is never shown to the sender. The form has a hidden trap box and allows 3 requests per visitor per 10 minutes.

### Upload alerts

Admins get one summary email each hour that files were uploaded (from any source: device, Google Drive, Dropbox) into a MemoryBank, the Admin Folder or Shared Documents. Nobody gets an email for their own uploads. When the browser reports a finished batch, the files are marked with hidden Drive properties (`alertState`); a Vercel cron job (`vercel.json`, every hour on the hour, `/api/cron/upload-digest`) then emails each admin what is waiting and marks it "sent", so each file is mentioned once. Each person and place gets a section listing up to 10 file names. Uploads into an admin's own MemoryBank are private, so the summary says only that files were added. Vercel Cron on the Hobby plan runs at most once a day, so hourly needs a Pro team. Setting `CRON_SECRET` in Vercel is optional extra protection: without it the job accepts only Vercel's cron agent. The emails use the same Resend key and sender as sign-in links (`RESEND_API_KEY`, `EMAIL_FROM`). Files the app makes itself, like signed releases, don't send one.

### 3. Local environment

```bash
cp .env.example .env.local
npx auth secret            # or: openssl rand -base64 32  -> AUTH_SECRET
# fill in AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET, ADMIN_EMAILS and the NEXT_PUBLIC_* values
```

`DRIVE_ROOT_FOLDER_ID` is already set to the MemoryBank folder in `.env.example`.

### 4. Authorize the owner account (one time)

The owner is the Google account that owns (or has Editor access to) the MemoryBank folder. All files are written as this account and count against its Drive quota.

```bash
node --env-file=.env.local scripts/get-refresh-token.mjs
```

Open the printed URL, sign in as the owner account, and approve. The script checks it can edit the folder, lists the Story folders it found, and prints `DRIVE_OWNER_REFRESH_TOKEN`. Add that to `.env.local`.

The app asks the owner account for the full Drive scope (it needs to see the Story folders you created) and the Sheets scope. The token only lives in your environment variables, and the app only operates inside the MemoryBank folder.

### 5. Run it

```bash
npm install
npm run dev     # http://localhost:3000   (admin page: /admin)
```

## Deploy on Vercel with memorybank.zia.works

1. Push to GitHub (`https://github.com/ziaworks/memorybank`).
2. In Vercel: **Add New > Project**, import the repo, and add every variable from `.env.example` (Production and Preview), including `ADMIN_EMAILS`. Deploy.
3. In the Vercel project: **Settings > Domains > Add** `memorybank.zia.works`.
4. In Squarespace: **Domains > zia.works > DNS Settings > Add record**:

   | Type  | Host         | Data                   |
   | ----- | ------------ | ---------------------- |
   | CNAME | `memorybank` | `cname.vercel-dns.com` |

   (Use the exact value Vercel shows on the Domains screen if it differs.) Verification and HTTPS usually finish within minutes.
5. Make sure `https://memorybank.zia.works` is in the OAuth client's origins and redirect URIs (step 1.4) and the Dropbox domain list (step 2).

## Going live

While the OAuth consent screen is in **Testing**:

- only listed test users can sign in, and
- **Google expires the owner refresh token after 7 days**, which would break uploads.

Before real use, set the consent screen to **In production** (Publish app). Because the app requests Drive and Sheets for your own account, Google will show an "unverified app" screen when you authorize the owner; click Advanced and continue. Re-run `scripts/get-refresh-token.mjs` after publishing so the token you store is a non-expiring one. Regular users only grant basic profile access at sign-in, plus the per-file Google Drive picker if they use it.

## Limits and notes

- Total storage is the owner account's Drive quota (15 GB free, more with Google One / Workspace).
- Max 5 GB per file. Dropping whole folders is not supported yet; drop the files inside.
- Google Docs/Sheets/Slides picked from Drive are saved as PDF.
- Dropbox files are copied server-side. Very large Dropbox files (many GB) may exceed the 300 s function limit; upload those from the device instead.
- Look and feel follows page 4 of the Shutterfly deck: cream page (`#F7F6EF`) in a thick orange frame (`#F17336`), bold-italic Lora headlines, burnt-orange table-header bars (`#E2623A`) with dark olive borders. All colors are CSS variables at the top of `app/globals.css`.
