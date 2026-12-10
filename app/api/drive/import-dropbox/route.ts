import { pipeline, Readable, Transform } from "node:stream";
import type { ReadableStream as NodeWebStream } from "node:stream/web";
import { NextResponse } from "next/server";
import { saveStream } from "@/lib/drive";
import { getUserContext } from "@/lib/session";

export const maxDuration = 300;

const MAX_BYTES = 5 * 1024 * 1024 * 1024;

/** Passes bytes through, but errors once more than `max` have been seen. */
function limitBytes(max: number, onExceed: () => void) {
  let seen = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      seen += chunk.length;
      if (seen > max) {
        onExceed();
        callback(new Error("File larger than 5 GB"));
      } else {
        callback(null, chunk);
      }
    },
  });
}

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
    if (ctx.status === "needs_signup")
      return NextResponse.json({ error: "Finish signing up first" }, { status: 403 });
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
    // Fast reject when the server declares a size. A missing or bogus header is
    // NOT trusted: the byte counter below enforces the limit either way.
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_BYTES) {
      return NextResponse.json({ error: "File larger than 5 GB" }, { status: 413 });
    }

    let exceeded = false;
    const limiter = limitBytes(MAX_BYTES, () => {
      exceeded = true;
    });
    // pipeline() tears down the download as soon as the limiter errors.
    const body = pipeline(
      Readable.fromWeb(res.body as unknown as NodeWebStream),
      limiter,
      () => {},
    );

    try {
      const saved = await saveStream({
        folderId: ctx.folder.id,
        name: cleanName,
        mimeType: res.headers.get("content-type") ?? "application/octet-stream",
        body,
      });
      return NextResponse.json({ id: saved.id, name: saved.name });
    } catch (err) {
      // The upload is aborted mid-stream, so Drive never creates a partial file.
      if (exceeded) {
        return NextResponse.json({ error: "File larger than 5 GB" }, { status: 413 });
      }
      throw err;
    }
  } catch (err) {
    console.error("[drive/import-dropbox]", err);
    return NextResponse.json({ error: "Could not import from Dropbox" }, { status: 500 });
  }
}
