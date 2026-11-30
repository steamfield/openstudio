/** The shared top bar for the library and new-chart screens. */

import type { ReactNode } from 'react';

/** Shows the brand link and the active screen's controls. */
export function LibraryTopBar({ children }: { children: ReactNode }) {
  return (
    <header className="flex min-h-topbar min-w-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line-strong px-4 py-1">
      <a
        href="#/"
        className="type-body-large inline-flex min-h-control items-center gap-2 tracking-brand text-ink no-underline focus-visible:focus-ring"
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
      {children}
    </header>
  );
}
