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
  // OpenChart selectElement focuses its SVG without preventScroll:
  // https://github.com/tryopendata/openchart/issues/177.
  // Chromium can still abort a reader scroll inside focus() itself; only the
  // upstream fix can prevent that. Avoid cancelling it again from this wrapper.
  // Make the focus-caused scroll synchronous so it can be measured. An unchanged
  // position must not trigger scrollTo, which cancels the reader's smooth scroll.
  const root = document.documentElement;
  const behavior = root.style.getPropertyValue('scroll-behavior');
  const priority = root.style.getPropertyPriority('scroll-behavior');
  root.style.setProperty('scroll-behavior', 'auto', 'important');
  try {
    action();
  } finally {
    if (document.activeElement !== before) {
      if (
        before !== document.body &&
        (before instanceof HTMLElement || before instanceof SVGElement)
      ) {
        before.focus({ preventScroll: true });
      } else if (
        document.activeElement instanceof HTMLElement ||
        document.activeElement instanceof SVGElement
      ) {
        document.activeElement.blur();
      }
    }
    if (window.scrollX !== scrollX || window.scrollY !== scrollY) {
      window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
    }
    if (behavior) root.style.setProperty('scroll-behavior', behavior, priority);
    else root.style.removeProperty('scroll-behavior');
  }
}
