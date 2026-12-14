import "server-only";
import { crc32 } from "node:zlib";

/**
 * A .zip written as it is sent, so big files never have to be held in memory.
 * Nothing is compressed: photos and videos already are.
 */

export type ZipEntry = {
  /** The name inside the zip. No two entries may share one. */
  name: string;
  open: () => Promise<ReadableStream<Uint8Array>>;
};

// The most a plain zip can describe. Callers keep well under it.
const MAX_BYTES = 0xffffffff;

// Bit 3: sizes follow each file. Bit 11: names are UTF-8.
const FLAGS = 0x0808;

/** `when` as the two numbers a zip stores. */
function zipTime(when: Date): [number, number] {
  const time =
    (when.getHours() << 11) | (when.getMinutes() << 5) | Math.floor(when.getSeconds() / 2);
  const date =
    ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  return [time, date];
}

async function* parts(entries: ZipEntry[]): AsyncGenerator<Uint8Array> {
  const [time, date] = zipTime(new Date());
  const directory: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(FLAGS, 6);
    header.writeUInt16LE(time, 10);
    header.writeUInt16LE(date, 12);
    header.writeUInt16LE(name.length, 26);
    const start = offset;
    yield header;
    yield name;
    offset += header.length + name.length;

    let crc = 0;
    let size = 0;
    const reader = (await entry.open()).getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        crc = crc32(value, crc);
        size += value.length;
        offset += value.length;
        if (offset > MAX_BYTES) throw new Error("Too much for one zip");
        yield value;
      }
    } finally {
      // Stops the download from Drive if the zip is abandoned part way.
      reader.cancel().catch(() => {});
    }

    const after = Buffer.alloc(16);
    after.writeUInt32LE(0x08074b50, 0);
    after.writeUInt32LE(crc, 4);
    after.writeUInt32LE(size, 8);
    after.writeUInt32LE(size, 12);
    yield after;
    offset += after.length;

    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt16LE(FLAGS, 8);
    record.writeUInt16LE(time, 12);
    record.writeUInt16LE(date, 14);
    record.writeUInt32LE(crc, 16);
    record.writeUInt32LE(size, 20);
    record.writeUInt32LE(size, 24);
    record.writeUInt16LE(name.length, 28);
    record.writeUInt32LE(start, 42);
    directory.push(record, name);
  }

  const size = directory.reduce((total, part) => total + part.length, 0);
  yield* directory;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(directory.length / 2, 8);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  yield end;
}

export function zipStream(entries: ZipEntry[]): ReadableStream<Uint8Array> {
  const source = parts(entries);
  // A file that fails breaks the download, rather than leaving a zip that looks whole.
  return new ReadableStream({
    async pull(controller) {
      const { done, value } = await source.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    async cancel() {
      await source.return(undefined);
    },
  });
}
