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
  if (document.activeElement !== before) {
    if (before instanceof HTMLElement || before instanceof SVGElement) {
      before.focus({ preventScroll: true });
    } else if (
      document.activeElement instanceof HTMLElement ||
      document.activeElement instanceof SVGElement
    ) {
      document.activeElement.blur();
    }
  }
  if (window.scrollX !== scrollX || window.scrollY !== scrollY) window.scrollTo(scrollX, scrollY);
}
