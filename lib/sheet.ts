import "server-only";
import { auth as gauth, drive as gdrive } from "@googleapis/drive";
import { sheets as gsheets } from "@googleapis/sheets";
import { ownerAuth, q, requireEnv } from "@/lib/drive";

/**
 * Keeps the "MemoryBank_User_Database" Google Sheet (in the root folder) in
 * sync with sign-ups and admin assignments. Drive folder metadata is the source
 * of truth for folder access; the sheet is the record of who has signed up.
 *
 * Columns are matched by header name, so existing columns/ordering are kept
 * and any missing ones are appended to the right of row 1.
 */

const SHEET_NAME = "MemoryBank_User_Database";
const HEADERS = [
  "First Name",
  "Last Name",
  "Email",
  "Assigned Story",
  "Folder",
  "Status",
  "Updated At",
  "Updated By",
  "Phone Number",
  "Release Link",
  "Role",
] as const;
type Header = (typeof HEADERS)[number];

export type SheetRecord = {
  firstName: string;
  lastName: string;
  email: string;
  updatedBy: string;
  /** Left out, these keep whatever the row already says. */
  story?: string;
  folder?: string;
  status?: "Active" | "Removed";
  phone?: string;
  releaseLink?: string;
  role?: "Admin" | "User";
};

let cachedId: string | null = null;

async function findSpreadsheetId(): Promise<string> {
  if (process.env.DRIVE_USER_DB_SHEET_ID) return process.env.DRIVE_USER_DB_SHEET_ID;
  if (cachedId) return cachedId;
  const drive = gdrive({ version: "v3", auth: ownerAuth() as InstanceType<typeof gauth.OAuth2> });
  const root = requireEnv("DRIVE_ROOT_FOLDER_ID");
  const res = await drive.files.list({
    q: `'${q(root)}' in parents and name='${SHEET_NAME}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`,
    fields: "files(id)",
    pageSize: 1,
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  const id = res.data.files?.[0]?.id;
  if (!id) throw new Error(`Spreadsheet "${SHEET_NAME}" not found in the root folder`);
  cachedId = id;
  return id;
}

function colLetter(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();

async function readSheet() {
  const spreadsheetId = await findSpreadsheetId();
  // The sheets client accepts the same google-auth-library client.
  const sheets = gsheets({ version: "v4", auth: ownerAuth() as never });

  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties.title",
  });
  const title = meta.data.sheets?.[0]?.properties?.title ?? "Sheet1";
  const range = (a1: string) => `'${title.replace(/'/g, "''")}'!${a1}`;

  const got = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: range("A:Z"),
  });
  const rows = got.data.values ?? [];
  const header = (rows[0] ?? []).map((h) => String(h ?? ""));
  return { sheets, spreadsheetId, range, rows, header };
}

/** Index of the row for `email` (skipping the header row), or -1. */
function rowFor(rows: unknown[][], emailColumn: number, email: string): number {
  if (emailColumn < 0) return -1;
  return rows.findIndex((row, r) => r > 0 && norm(row?.[emailColumn]) === norm(email));
}

/** One row of the sheet, keyed by column heading. */
export type UserRow = Record<string, string>;

export async function listUserRows(): Promise<UserRow[]> {
  const { rows, header } = await readSheet();
  return rows
    .slice(1)
    .map((row) =>
      Object.fromEntries(header.map((h, i) => [h.trim(), String(row[i] ?? "").trim()])),
    );
}

/** The row for `email`, or null if there is none. */
export async function findUserRow(email: string): Promise<UserRow | null> {
  return (await listUserRows()).find((row) => norm(row.Email) === norm(email)) ?? null;
}

/**
 * Rewrites "Assigned Story" wherever it no longer matches, such as after a Story
 * folder is renamed in Drive. `current` maps each email to its Story's name.
 */
export async function syncStoryNames(current: Map<string, string>): Promise<void> {
  const { sheets, spreadsheetId, range, rows, header } = await readSheet();
  const emailColumn = header.findIndex((x) => norm(x) === norm("Email"));
  const storyColumn = header.findIndex((x) => norm(x) === norm("Assigned Story"));
  if (emailColumn < 0 || storyColumn < 0) return;

  const data = rows.flatMap((row, r) => {
    const name = r > 0 ? current.get(norm(row[emailColumn])) : undefined;
    if (name === undefined || String(row[storyColumn] ?? "").trim() === name.trim()) return [];
    return [{ range: range(`${colLetter(storyColumn)}${r + 1}`), values: [[name]] }];
  });
  if (data.length === 0) return;
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: { valueInputOption: "RAW", data },
  });
}

/** Insert or update the row for `rec.email`. Throws on failure (caller decides how loud to be). */
export async function upsertUserRow(rec: SheetRecord): Promise<void> {
  const { sheets, spreadsheetId, range, rows, header } = await readSheet();

  // Map each wanted header to a column, appending any that are missing.
  const col = {} as Record<Header, number>;
  let headerChanged = header.length === 0;
  for (const h of HEADERS) {
    let i = header.findIndex((x) => norm(x) === norm(h));
    if (i < 0) {
      header.push(h);
      i = header.length - 1;
      headerChanged = true;
    }
    col[h] = i;
  }
  if (headerChanged) {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: range(`A1:${colLetter(header.length - 1)}1`),
      valueInputOption: "RAW",
      requestBody: { values: [header] },
    });
  }

  const values: Record<Header, string | undefined> = {
    "First Name": rec.firstName,
    "Last Name": rec.lastName,
    Email: rec.email.toLowerCase(),
    "Assigned Story": rec.story,
    Folder: rec.folder,
    Status: rec.status,
    "Updated At": new Date().toISOString(),
    "Updated By": rec.updatedBy,
    "Phone Number": rec.phone,
    "Release Link": rec.releaseLink,
    Role: rec.role,
  };

  const rowIndex = rowFor(rows, col.Email, rec.email);
  // Someone who signs up before an admin assigns them starts as Pending.
  if (rowIndex < 0) {
    values.Status ??= "Pending";
    values.Role ??= "User";
  }

  // Start from the existing row so unrelated columns the admin added survive.
  const out: string[] = Array.from({ length: header.length }, (_, i) =>
    rowIndex >= 0 ? String(rows[rowIndex]?.[i] ?? "") : "",
  );
  for (const h of HEADERS) {
    const value = values[h];
    if (value !== undefined) out[col[h]] = value;
  }

  const last = colLetter(header.length - 1);
  if (rowIndex >= 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: range(`A${rowIndex + 1}:${last}${rowIndex + 1}`),
      valueInputOption: "RAW",
      requestBody: { values: [out] },
    });
  } else {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: range(`A:${last}`),
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: [out] },
    });
  }
}
