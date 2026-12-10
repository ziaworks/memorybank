import type { Metadata } from "next";
import Link from "next/link";
import PageShell from "@/components/PageShell";
import { RELEASE_PARAGRAPHS, RELEASE_TITLE } from "@/lib/release";

export const metadata: Metadata = { title: "Usage Terms | MemoryBank" };

export default function ReleasePage() {
  return (
    <PageShell>
      <header className="text-center">
        <h1 className="title text-[clamp(1.35rem,3.5vw,1.875rem)] leading-[1.3]">{RELEASE_TITLE}</h1>
      </header>

      {/* The column is centered; long text stays left-aligned so it is easy to read. */}
      <main className="mx-auto mt-8 w-full max-w-2xl space-y-5 text-base leading-relaxed [overflow-wrap:anywhere]">
        {RELEASE_PARAGRAPHS.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </main>

      <p className="mt-10 text-center">
        <Link href="/" className="underline underline-offset-4 hover:text-orange-ink">
          Back to MemoryBank
        </Link>
      </p>
    </PageShell>
  );
}
