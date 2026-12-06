/**
 * Selecting a part through OpenChart focuses the chart's SVG, which can also
 * scroll the page. A landing demo selects parts while the reader reads, so it
 * puts focus and scroll back where they were: the page never moves under the
 * reader because a demo selected something.
 */

/** Runs `action`, then restores the focused element and the page's scroll position. */
export function withoutFocusMove(action: () => void): void {
  const before = document.activeElement;
  const { scrollX, scrollY } = window;
  action();
  const movedFocus = document.activeElement !== before;
  if (movedFocus) {
    if (before instanceof HTMLElement || before instanceof SVGElement) {
      // Body is the active element before a reader focuses any control, but it
      // cannot receive focus back without a tabindex. Restore it synchronously,
      // including its focusin event, without adding a permanent tab stop.
      const focusBody = before === document.body && !before.hasAttribute('tabindex');
      if (focusBody) before.setAttribute('tabindex', '-1');
      before.focus({ preventScroll: true });
      if (focusBody) before.removeAttribute('tabindex');
    } else if (
      document.activeElement instanceof HTMLElement ||
      document.activeElement instanceof SVGElement
    ) {
      document.activeElement.blur();
    }
  }
  // Focus can queue a smooth scroll before scrollX/Y have changed. Cancel that
  // pending movement too; restoring with CSS's smooth behavior leaves it running.
  if (movedFocus || window.scrollX !== scrollX || window.scrollY !== scrollY) {
    window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
  }
}
