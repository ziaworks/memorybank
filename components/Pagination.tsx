import { smallButton } from "@/components/ui";

/** Page numbers to offer, with "gap" where some are skipped. */
function pageList(current: number, total: number): (number | "gap")[] {
  const wanted = Array.from({ length: total }, (_, i) => i + 1).filter(
    (n) => total <= 7 || n === 1 || n === total || Math.abs(n - current) <= 1,
  );
  return wanted.flatMap((n, i) => (i > 0 && n - wanted[i - 1] > 1 ? ["gap" as const, n] : [n]));
}

export default function Pagination({
  current,
  total,
  label,
  onChange,
}: {
  current: number;
  total: number;
  label: string;
  onChange: (page: number) => void;
}) {
  if (total <= 1) return null;
  return (
    <nav aria-label={label} className="mt-3 flex flex-wrap justify-center gap-2">
      <button
        type="button"
        onClick={() => onChange(current - 1)}
        disabled={current === 1}
        aria-label="Previous page"
        className={smallButton}
      >
        ‹
      </button>
      {pageList(current, total).map((n, i) =>
        n === "gap" ? (
          <span key={`gap-${i}`} className="self-center px-1 text-orange-ink">
            …
          </span>
        ) : (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-label={`Page ${n}`}
            aria-current={n === current ? "page" : undefined}
            className={`${smallButton} ${n === current ? "bg-orange-deep text-ink!" : ""}`}
          >
            {n}
          </button>
        ),
      )}
      <button
        type="button"
        onClick={() => onChange(current + 1)}
        disabled={current === total}
        aria-label="Next page"
        className={smallButton}
      >
        ›
      </button>
    </nav>
  );
}
