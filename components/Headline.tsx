const SIZE = {
  hero: "text-[length:min(5.5rem,7.8cqw)]",
  page: "text-[length:min(4.5rem,7.8cqw)]",
};

/** The site headline, centered and always on one line. */
export default function Headline({ size }: { size: keyof typeof SIZE }) {
  return (
    // Sized from this box's width (cqw): the words are about 12.6 times the font size.
    <div className="@container w-full">
      <h1 className={`title whitespace-nowrap text-center leading-[1.2] ${SIZE[size]}`}>
        See What Memories Can Do
      </h1>
    </div>
  );
}
