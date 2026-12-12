/**
 * The font faces a spec's SVG text is drawn in, and waiting for them to load. OpenChart measures
 * text when it draws, so a chart drawn before its faces load keeps the fallback's metrics.
 */
import { DEFAULT_THEME } from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '../../lib/studio-demo';

/** The weights OpenChart draws chart text in: one ladder of regular, medium, semibold and bold. */
const TEXT_WEIGHTS = [400, 500, 600, 700] as const;

/** Each font stack `spec` draws SVG text in: its theme's family, or OpenChart's, and each chrome element's. */
export function textStacks(spec: SupportedSpec): string[] {
  const theme = 'theme' in spec ? spec.theme : undefined;
  const stacks = [
    theme?.fonts?.family ?? DEFAULT_THEME.fonts.family,
    ...Object.values(theme?.chrome ?? {}).map((chrome) => chrome?.fontFamily),
  ];
  return stacks.filter((stack): stack is string => typeof stack === 'string');
}

/**
 * Whether every declared face `font` (a CSS font shorthand) names has loaded; a stack the browser
 * can't parse counts as loaded.
 *
 * @throws Whatever `document.fonts.check` throws other than a SyntaxError.
 */
export function fontLoaded(font: string): boolean {
  try {
    return document.fonts.check(font);
  } catch (error) {
    // A theme can name a family CSS can't parse; the browser draws it in a fallback either way.
    if (error instanceof DOMException && error.name === 'SyntaxError') return true;
    throw error;
  }
}

/**
 * Resolves once the declared faces `spec`'s SVG text uses have loaded, or null when they all have
 * already. Resolves after a failed load too.
 */
export function facesLoaded(spec: SupportedSpec): Promise<void> | null {
  const pending = textStacks(spec)
    .flatMap((stack) => TEXT_WEIGHTS.map((weight) => `${weight} 16px ${stack}`))
    .filter((font) => !fontLoaded(font));
  if (pending.length === 0) return null;
  // A face that fails to load leaves the browser's fallback, which is what the chart draws in then.
  return Promise.allSettled(pending.map((font) => document.fonts.load(font))).then(() => undefined);
}
