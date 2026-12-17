import { canSeeFiles, requireStaff } from "@/lib/admin";
import {
  findBank,
  findPersonFolder,
  findSharedFolder,
  listAdminUploads,
  listUserFiles,
  openFile,
} from "@/lib/drive";
import { canDownload, formatBytes, ZIP_LIMIT_BYTES } from "@/lib/format";
import { zipStream } from "@/lib/zip";

export const maxDuration = 300;

type Source = { name: string; files: () => Promise<Awaited<ReturnType<typeof listUserFiles>>> };

/** Both file lists of a MemoryBank: its own and what admins added. */
const bankFiles = (folderId: string) => async () =>
  (await Promise.all([listUserFiles(folderId), listAdminUploads(folderId)])).flat();

/** The folder asked for, if this admin or viewer may read it. The same rules as for one file. */
async function source(email: string, from: string, folderId: string): Promise<Source | null> {
  if (from === "people") {
    const person = await findPersonFolder(folderId);
    if (!person || !(await canSeeFiles(email, person.email))) return null;
    return { name: person.folderName, files: bankFiles(folderId) };
  }
  if (from === "banks") {
    const bank = await findBank(folderId);
    return bank && { name: bank.name, files: bankFiles(folderId) };
  }
  if (from === "folders") {
    const shared = await findSharedFolder(folderId);
    return shared && { name: shared.trail.at(-1)!.name, files: () => listUserFiles(folderId) };
  }
  return null;
}

/** "photo.jpg", "photo (2).jpg"...: names in a zip must differ, and can't be paths. */
function entryNames(names: string[]): string[] {
  const taken = new Set<string>();
  return names.map((raw) => {
    const clean = raw.replace(/[\u0000-\u001f\\/:]/g, "_").replace(/^\.+$/, "file") || "file";
    const dot = clean.lastIndexOf(".");
    const [base, ext] = dot > 0 ? [clean.slice(0, dot), clean.slice(dot)] : [clean, ""];
    let name = clean;
    // Compared without capitals, as a Mac would when unpacking.
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} (${n})${ext}`;
    taken.add(name.toLowerCase());
    return name;
  });
}

/** Sends the chosen files of one folder as a .zip. */
export async function POST(req: Request) {
  const staff = await requireStaff();
  if (!staff) return new Response("Not allowed", { status: 403 });
  try {
    const form = await req.formData();
    const folder = await source(
      staff.email,
      String(form.get("from") ?? ""),
      String(form.get("folderId") ?? ""),
    );
    if (!folder) return new Response("That folder was not found.", { status: 404 });

    // Only files listed in that folder, whatever else was asked for.
    const wanted = new Set(form.getAll("id").map(String));
    const files = (await folder.files()).filter((f) => wanted.has(f.id) && canDownload(f.mimeType));
    if (files.length === 0) return new Response("No files to download.", { status: 404 });
    if (files.reduce((total, f) => total + (f.size ?? 0), 0) > ZIP_LIMIT_BYTES) {
      return new Response(
        `Choose fewer files: one zip holds up to ${formatBytes(ZIP_LIMIT_BYTES)}.`,
        { status: 413 },
      );
    }

    // Google's own documents come out as PDFs.
    const names = entryNames(
      files.map((f) =>
        f.mimeType.startsWith("application/vnd.google-apps") ? `${f.name}.pdf` : f.name,
      ),
    );
    const zip = zipStream(
      files.map((f, i) => ({
        name: names[i],
        open: async () => {
          const content = await openFile(f);
          if (!content) throw new Error(`Could not read ${f.id}`);
          return content.res.body!;
        },
      })),
    );
    return new Response(zip, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${folder.name}.zip`)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[admin/zip]", err);
    return new Response("Could not make the zip.", { status: 500 });
  }
}
