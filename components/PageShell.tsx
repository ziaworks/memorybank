/** The outlined buttons at the top of signed-in pages. */
export const navButton =
  "label flex min-h-11 min-w-28 items-center justify-center whitespace-nowrap border-2 border-orange px-4 py-2 transition hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-ink";

/**
 * The column every page sits in: centered inside the orange frame, with the
 * wordmark at the bottom. `centered` also centers the content top to bottom.
 */
export default function PageShell({
  children,
  centered = false,
  belowLogo,
}: {
  children: React.ReactNode;
  centered?: boolean;
  belowLogo?: React.ReactNode;
}) {
  return (
    <div className="page-shell mx-auto flex w-full max-w-6xl flex-col px-4 py-6 sm:px-8 sm:py-8">
      <div className={`flex flex-1 flex-col ${centered ? "justify-center" : ""}`}>{children}</div>
      <footer className="mt-8 flex flex-col items-center">
        <span className="font-serif text-lg font-semibold tracking-tight text-peach">MemoryBank</span>
        {belowLogo}
      </footer>
    </div>
  );
}
