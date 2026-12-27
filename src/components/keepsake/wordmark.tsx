import Link from "next/link";

/** The name, set one way everywhere, and always a way home. */
export function Wordmark({
  href,
  compactOnPhone = false,
}: {
  href: string;
  /** Where four nav labels share the row, a narrow phone gets the monogram. */
  compactOnPhone?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`inline-flex min-w-6 items-center font-serif text-[24px] tracking-[-0.02em] pointer-coarse:min-h-11 ${compactOnPhone ? "max-sm:text-[19px]" : ""}`}
    >
      <span className={compactOnPhone ? "max-[390px]:sr-only" : undefined}>
        TravleBuddy
      </span>
      {compactOnPhone && (
        <span aria-hidden className="min-[390px]:hidden">
          tb
        </span>
      )}
    </Link>
  );
}
