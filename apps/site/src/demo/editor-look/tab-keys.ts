/** Imitates apps/web/src/ui/Tabs.tsx. */
/**
 * Keyboard movement in a landing island's tablist, as the ARIA tabs pattern
 * has it with automatic activation: the arrow keys move to the next or
 * previous tab and wrap around, Home and End go to the first and last. The
 * island selects the tab this returns and moves focus to it.
 */

/** The tab `key` moves to from `current`, or null for a key the tablist leaves alone. */
export function tabForKey<T>(tabs: readonly T[], current: T, key: string): T | null {
  const index = tabs.indexOf(current);
  if (index < 0 || tabs.length === 0) return null;
  switch (key) {
    case 'ArrowRight':
      return tabs[(index + 1) % tabs.length] ?? null;
    case 'ArrowLeft':
      return tabs[(index - 1 + tabs.length) % tabs.length] ?? null;
    case 'Home':
      return tabs[0] ?? null;
    case 'End':
      return tabs.at(-1) ?? null;
    default:
      return null;
  }
}
