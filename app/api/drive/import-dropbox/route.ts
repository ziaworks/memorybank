import { Readable } from "node:stream";
import type { ReadableStream as NodeWebStream } from "node:stream/web";
import { NextResponse } from "next/server";
import { saveStream } from "@/lib/drive";
import { getUserContext } from "@/lib/session";

export const maxDuration = 300;

const MAX_BYTES = 5 * 1024 * 1024 * 1024;

function isDropboxHost(host: string) {
  return (
    host === "www.dropbox.com" ||
    host === "dropbox.com" ||
    host === "dl.dropbox.com" ||
    host.endsWith(".dropboxusercontent.com")
  );
}

/** Follows redirects manually so every hop stays on a Dropbox host (SSRF guard). */
async function fetchDropbox(link: string): Promise<Response> {
  let url = new URL(link);
  for (let hop = 0; hop < 5; hop++) {
    if (url.protocol !== "https:" || !isDropboxHost(url.hostname)) {
      throw new Error("Link is not a Dropbox link");
    }
    const res = await fetch(url, { redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next) throw new Error("Bad redirect from Dropbox");
      url = new URL(next, url);
      continue;
    }
    return res;
  }
  throw new Error("Too many redirects");
}

export async function POST(req: Request) {
  try {
    const ctx = await getUserContext();
    if (ctx.status === "signed_out")
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    if (ctx.status === "not_assigned")
      return NextResponse.json({ error: "Your account has not been set up yet" }, { status: 403 });

    const { name, link } = (await req.json()) as { name?: string; link?: string };
    const cleanName = (name ?? "").replace(/[\\/]/g, "_").trim().slice(0, 255);
    if (!cleanName || !link) {
      return NextResponse.json({ error: "Missing file name or link" }, { status: 400 });
    }

    const res = await fetchDropbox(link);
    if (!res.ok || !res.body) {
      return NextResponse.json({ error: "Dropbox download failed" }, { status: 502 });
    }
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > MAX_BYTES) {
      return NextResponse.json({ error: "File larger than 5 GB" }, { status: 413 });
    }

    const saved = await saveStream({
      folderId: ctx.folder.id,
      name: cleanName,
      mimeType: res.headers.get("content-type") ?? "application/octet-stream",
      body: Readable.fromWeb(res.body as unknown as NodeWebStream),
    });
    return NextResponse.json({ id: saved.id, name: saved.name });
  } catch (err) {
    console.error("[drive/import-dropbox]", err);
    return NextResponse.json({ error: "Could not import from Dropbox" }, { status: 500 });
  }
}
