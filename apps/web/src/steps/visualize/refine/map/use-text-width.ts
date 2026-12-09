/**
 * Measures text in the font an element is drawn in, so a layout that places labels side by side
 * uses the widths the reader's browser draws rather than an estimate: a fallback font, a platform
 * that rounds glyph advances, or a late-loading web font all change them.
 */
import { useCallback, useLayoutEffect, useMemo, useState } from 'react';

/** The pixel width of `text` as drawn in the measured element's font. */
export type TextWidth = (text: string) => number;

/** The canvas font shorthand for `element`'s computed font. */
function fontOf(element: Element): string {
  const { fontStyle, fontWeight, fontSize, fontFamily } = getComputedStyle(element);
  return `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
}

/**
 * A ref for an element drawn in the labels' font, and the width of a text in that font. Until the
 * element mounts (or where no canvas is available) `estimate` stands in. Widths are measured again
 * when a web font finishes loading, since the font the labels draw in may have changed.
 */
export function useTextWidth(estimate: TextWidth): {
  sample: (element: HTMLElement | null) => void;
  width: TextWidth;
} {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [fontsLoaded, setFontsLoaded] = useState(0);
  useLayoutEffect(() => {
    const fonts = document.fonts;
    const remeasure = () => setFontsLoaded((count) => count + 1);
    fonts.addEventListener('loadingdone', remeasure);
    return () => fonts.removeEventListener('loadingdone', remeasure);
  }, []);
  const context = useMemo(() => {
    // Read once per font load so a swapped-in web font is measured.
    void fontsLoaded;
    if (!element) return undefined;
    const drawing = document.createElement('canvas').getContext('2d');
    if (drawing) drawing.font = fontOf(element);
    return drawing ?? undefined;
  }, [element, fontsLoaded]);
  const width = useCallback<TextWidth>(
    (text) => (context ? context.measureText(text).width : estimate(text)),
    [context, estimate],
  );
  return { sample: setElement, width };
}
