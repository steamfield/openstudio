/** The shared OpenStudio mark and library link in every top bar. */
export function Brand() {
  return (
    <a
      href="#/"
      className="type-body-large inline-flex min-h-control min-w-0 items-center justify-center gap-2 tracking-brand text-ink no-underline hover:text-ink-2 focus-visible:focus-ring"
    >
      <svg viewBox="0 0 18 18" aria-hidden="true" className="size-icon">
        <rect
          x="0.5"
          y="0.5"
          width="17"
          height="17"
          fill="none"
          stroke="currentColor"
          strokeDasharray="2 2"
        />
      </svg>
      <span className="font-bold">OpenStudio</span>
    </a>
  );
}
