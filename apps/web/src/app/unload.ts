/** Asks before a reload or a closed tab discards work that exists only in this page. */

/**
 * Shows the browser's leave warning whenever `isAtRisk` answers true as the page unloads.
 * Guards are independent: the warning shows while any of them is at risk.
 *
 * @returns Removes this guard and leaves the others in place.
 */
export function guardUnload(isAtRisk: () => boolean): () => void {
  const warn = (event: BeforeUnloadEvent) => {
    if (!isAtRisk()) return;
    event.preventDefault();
    event.returnValue = '';
  };
  window.addEventListener('beforeunload', warn);
  return () => window.removeEventListener('beforeunload', warn);
}
