import type { Metadata } from "next";
import PageShell from "@/components/PageShell";
import { RELEASE_PARAGRAPHS, RELEASE_TITLE } from "@/lib/release";

export const metadata: Metadata = { title: "Release | MemoryBank" };

export default function ReleasePage() {
  return (
    <PageShell>
      <header className="text-center">
        <h1 className="title text-[clamp(2.2rem,7vw,4rem)] leading-[1.2]">{RELEASE_TITLE}</h1>
      </header>

      {/* The column is centered; long text stays left-aligned so it is easy to read. */}
      <main className="mx-auto mt-8 w-full max-w-2xl space-y-5 text-base leading-relaxed [overflow-wrap:anywhere]">
        {RELEASE_PARAGRAPHS.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </main>
    </PageShell>
  );
}
