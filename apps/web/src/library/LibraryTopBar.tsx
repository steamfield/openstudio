/** The shared top bar for the library and new-chart screens. */

import type { ReactNode } from 'react';
import { Brand } from '../shared/Brand';

/** Shows the brand link and the active screen's controls. */
export function LibraryTopBar({ children }: { children: ReactNode }) {
  return (
    <header className="flex min-h-topbar min-w-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line-strong px-4 py-1">
      <Brand />
      {children}
    </header>
  );
}
