import { canonicalEmail } from "@/lib/email";
import "server-only";
import { auth as gauth, drive as gdrive } from "@googleapis/drive";
import { sheets as gsheets } from "@googleapis/sheets";
import { ownerAuth, q, requireEnv } from "@/lib/drive";

/**
 * Keeps the "MemoryBank_User_Database" Google Sheet (kept in Shared Documents) in
 * sync with sign-ups and admin assignments. Drive folder metadata is the source
 * of truth for folder access; the sheet is the record of who has signed up.
 *
 * Admins are listed on the "Admin List" tab, viewers on "Viewer List" and
 * everyone else on "User List", and a row moves across when someone's role
 * changes. Without an admin or viewer tab, those people share the user tab.
 *
 * Columns are matched by header name, so existing columns/ordering are kept
 * and any missing ones are appended to the right of row 1.
 */

const SHEET_NAME = "MemoryBank_User_Database";
const HEADERS = [
  "First Name",
  "Last Name",
  "Email",
  "Assigned to",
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
  role?: "Admin" | "User" | "Viewer";
};

let cachedId: string | null = null;

/**
 * The sheet is found by a property only this app can set, naming the root folder
 * it belongs to. So it can be moved or renamed in Drive, and another sheet with
 * the same name is never mistaken for it: admins come from this sheet. One that
 * has not been marked is found by name in the root folder.
 */
export async function findSpreadsheetId(): Promise<string> {
  if (process.env.DRIVE_USER_DB_SHEET_ID) return process.env.DRIVE_USER_DB_SHEET_ID;
  if (cachedId) return cachedId;
  const drive = gdrive({ version: "v3", auth: ownerAuth() as InstanceType<typeof gauth.OAuth2> });
  const root = requireEnv("DRIVE_ROOT_FOLDER_ID");
  const find = async (where: string) => {
    const res = await drive.files.list({
      q: `${where} and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`,
      fields: "files(id)",
      pageSize: 1,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    return res.data.files?.[0]?.id;
  };
  const id =
    (await find(`appProperties has { key='userDatabaseFor' and value='${q(root)}' }`)) ??
    (await find(`'${q(root)}' in parents and name='${SHEET_NAME}'`));
  if (!id) throw new Error(`Spreadsheet "${SHEET_NAME}" not found`);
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
// Two spellings of one Gmail address are one person.
const key = canonicalEmail;

/** `rows` includes the header row. */
type Tab = { sheetId: number; title: string; header: string[]; rows: string[][] };

const inTab = (tab: Tab | { title: string }, cells: string) =>
  `'${tab.title.replace(/'/g, "''")}'!${cells}`;

const columnOf = (header: string[], name: string) =>
  header.findIndex((x) => norm(x) === norm(name));

async function readSheet() {
  const spreadsheetId = await findSpreadsheetId();
  // The sheets client accepts the same google-auth-library client.
  const sheets = gsheets({ version: "v4", auth: ownerAuth() as never });

  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties(sheetId,title)",
  });
  const all = (meta.data.sheets ?? []).map((s) => ({
    sheetId: s.properties?.sheetId ?? 0,
    title: s.properties?.title ?? "Sheet1",
  }));
  const adminTab = all.find((t) => /admin/i.test(t.title));
  const viewerTab = all.find((t) => t !== adminTab && /viewer/i.test(t.title));
  const others = all.filter((t) => t !== adminTab && t !== viewerTab);
  const userTab = others.find((t) => /user/i.test(t.title)) ?? others[0] ?? all[0];
  const wanted = [
    userTab,
    ...(adminTab && adminTab !== userTab ? [adminTab] : []),
    ...(viewerTab && viewerTab !== userTab ? [viewerTab] : []),
  ];

  const got = await sheets.spreadsheets.values.batchGet({
    spreadsheetId,
    ranges: wanted.map((t) => inTab(t, "A:Z")),
  });
  const tabs: Tab[] = wanted.map((t, i) => {
    const rows = (got.data.valueRanges?.[i]?.values ?? []).map((row) =>
      row.map((v) => String(v ?? "")),
    );
    return { ...t, header: rows[0] ?? [], rows };
  });
  const tabOf = (t: { sheetId: number } | undefined, fallback: Tab) =>
    tabs.find((tab) => tab.sheetId === t?.sheetId) ?? fallback;
  return {
    sheets,
    spreadsheetId,
    tabs,
    users: tabs[0],
    admins: tabOf(adminTab, tabs[0]),
    viewers: tabOf(viewerTab, tabs[0]),
  };
}

/** Index of the row for `email` (skipping the header row), or -1. */
function rowFor(tab: Tab, email: string): number {
  const column = columnOf(tab.header, "Email");
  if (column < 0) return -1;
  const status = columnOf(tab.header, "Status");
  const mine = tab.rows.flatMap((row, r) => (r > 0 && key(row[column]) === key(email) ? [r] : []));
  // A row that says "Removed" gives way to a live row for the same mailbox, then the exact spelling.
  const live = (r: number) => norm(tab.rows[r][status]) !== "removed";
  const exact = (r: number) => norm(tab.rows[r][column]) === norm(email);
  return (
    mine.find((r) => live(r) && exact(r)) ??
    mine.find(live) ??
    mine.find(exact) ??
    mine[0] ??
    -1
  );
}

/** One row of the sheet, keyed by column heading. */
export type UserRow = Record<string, string>;

const toRow = (header: string[], row: string[]): UserRow =>
  Object.fromEntries(header.map((h, i) => [h.trim(), (row[i] ?? "").trim()]));

/** Everyone, from every tab. */
export async function listUserRows(): Promise<UserRow[]> {
  const { tabs } = await readSheet();
  return tabs.flatMap((tab) => tab.rows.slice(1).map((row) => toRow(tab.header, row)));
}

/** The row for `email`, or null if there is none. */
export async function findUserRow(email: string): Promise<UserRow | null> {
  const mine = (await listUserRows()).filter((row) => key(row.Email) === key(email));
  // A row that says "Removed" gives way to a live row for the same mailbox, then the exact spelling.
  const live = (row: UserRow) => norm(row.Status) !== "removed";
  const exact = (row: UserRow) => norm(row.Email) === norm(email);
  return (
    mine.find((row) => live(row) && exact(row)) ??
    mine.find(live) ??
    mine.find(exact) ??
    mine[0] ??
    null
  );
}

/**
 * Rewrites "Assigned to" wherever it no longer matches, such as after a Story
 * folder is renamed in Drive. `current` maps each email to its Story's name.
 */
export async function syncStoryNames(current: Map<string, string>): Promise<void> {
  const { sheets, spreadsheetId, tabs } = await readSheet();
  const byPerson = new Map([...current].map(([email, name]) => [key(email), name]));
  const data = tabs.flatMap((tab) => {
    const emailColumn = columnOf(tab.header, "Email");
    const storyColumn = columnOf(tab.header, "Assigned to");
    if (emailColumn < 0 || storyColumn < 0) return [];
    return tab.rows.flatMap((row, r) => {
      const name = r > 0 ? byPerson.get(key(row[emailColumn])) : undefined;
      if (name === undefined || (row[storyColumn] ?? "").trim() === name.trim()) return [];
      return [{ range: inTab(tab, `${colLetter(storyColumn)}${r + 1}`), values: [[name]] }];
    });
  });
  if (data.length === 0) return;
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: { valueInputOption: "RAW", data },
  });
}

/** Insert or update the row for `rec.email`. Throws on failure (caller decides how loud to be). */
export async function upsertUserRow(rec: SheetRecord): Promise<void> {
  const { sheets, spreadsheetId, tabs, users, admins, viewers } = await readSheet();
  const found = tabs.flatMap((tab) => {
    const index = rowFor(tab, rec.email);
    return index < 0 ? [] : [{ tab, index, row: toRow(tab.header, tab.rows[index]) }];
  });

  // Their role decides the tab. A row with no role stays where it is.
  const role = rec.role ?? found.find((f) => f.row.Role)?.row.Role;
  const target = role
    ? norm(role) === "admin"
      ? admins
      : norm(role) === "viewer"
        ? viewers
        : users
    : (found[0]?.tab ?? users);
  const existing = found.find((f) => f.tab === target);
  const elsewhere = found.filter((f) => f.tab !== target);

  const header = [...target.header];
  const columnFor = (name: string) => {
    const i = columnOf(header, name);
    return i >= 0 ? i : header.push(name) - 1;
  };

  // Start from the existing row so unrelated columns the admin added survive.
  const out: string[] = existing ? [...target.rows[existing.index]] : [];
  // A row coming from the other tab brings everything in it.
  for (const { row } of elsewhere) {
    for (const [name, value] of Object.entries(row)) {
      if (name && value) out[columnFor(name)] ||= value;
    }
  }

  const values: Record<Header, string | undefined> = {
    "First Name": rec.firstName,
    "Last Name": rec.lastName,
    // A person already in the sheet keeps the spelling they were added with.
    Email: found[0]?.row.Email?.trim().toLowerCase() || rec.email.toLowerCase(),
    "Assigned to": rec.story,
    Folder: rec.folder,
    Status: rec.status,
    "Updated At": new Date().toISOString(),
    "Updated By": rec.updatedBy,
    "Phone Number": rec.phone,
    "Release Link": rec.releaseLink,
    Role: rec.role,
  };
  // Someone who signs up before an admin assigns them starts as Pending.
  if (found.length === 0) {
    values.Status ??= "Pending";
    values.Role ??= "User";
  }
  for (const h of HEADERS) {
    const i = columnFor(h);
    const value = values[h];
    if (value !== undefined) out[i] = value;
  }

  // Headings the tab is missing go on the right of row 1.
  const last = colLetter(header.length - 1);
  if (header.length > target.header.length) {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: inTab(target, `A1:${last}1`),
      valueInputOption: "RAW",
      requestBody: { values: [header] },
    });
  }

  const cells = header.map((_, i) => out[i] ?? "");
  if (existing) {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: inTab(target, `A${existing.index + 1}:${last}${existing.index + 1}`),
      valueInputOption: "RAW",
      requestBody: { values: [cells] },
    });
  } else {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: inTab(target, `A:${last}`),
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: [cells] },
    });
  }

  // Only once it is safely written, take the old row off the other tab.
  if (elsewhere.length) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: elsewhere.map(({ tab, index }) => ({
          deleteDimension: {
            range: { sheetId: tab.sheetId, dimension: "ROWS", startIndex: index, endIndex: index + 1 },
          },
        })),
      },
    });
  }
}
