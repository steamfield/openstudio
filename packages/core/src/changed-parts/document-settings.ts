/** The settings a chart, a table and a map share: texts, alt text, motion and prepared rows. */
import type { Chrome } from '@opendata-ai/openchart-core';
import { altTextOf } from '../operations/alt-text';
import { isPlainObject } from '../project-format/fields';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { type KeyOf, type KeyPart, type Setting, settingsByKey } from './settings';

/** The keys every kind of spec has. */
export const DOCUMENT_KEYS = {
  // Prepared from the source and the recipe, which report for themselves.
  data: 'follows',
  fields: 'follows',
  chrome: 'split',
  a11y: 'split',
  animation: 'motion',
  // `sameTheme` compares these with the theme the project follows.
  theme: 'split',
  locale: 'theme',
  watermark: 'theme',
} as const satisfies Record<string, KeyPart>;

const CHROME_KEYS = {
  eyebrow: 'title',
  title: 'title',
  subtitle: 'subtitle',
  source: 'source',
  byline: 'byline',
  footer: 'notes',
  logo: 'theme',
  brand: 'theme',
} as const satisfies Record<KeyOf<Chrome>, KeyPart>;

/** A text without a style of its own is the same written plain or as `{ text }`, and empty is none. */
function chromeText(value: unknown): unknown {
  const text = isPlainObject(value) && Object.keys(value).join() === 'text' ? value.text : value;
  return text === '' ? undefined : text;
}

/** The texts around the drawing, and the theme's logo and brand line among them. */
export function chromeSettings(chrome: Chrome | undefined, path: string): Setting[] {
  return settingsByKey(chrome, CHROME_KEYS, path).map((setting) => ({
    ...setting,
    value: chromeText(setting.value),
  }));
}

/** The settings every kind of spec keeps outside its own keys. */
export function documentSettings(spec: SupportedSpec): Setting[] {
  const { description: _alt, ...access } = spec.a11y ?? {};
  return [
    ...chromeSettings(spec.chrome, 'spec.chrome'),
    { part: 'alt', path: 'spec.a11y.description', value: altTextOf(spec) || undefined },
    { part: 'alt', path: 'spec.a11y', value: access },
    {
      part: 'type',
      path: 'spec.type',
      value: chartOf(spec) ? 'chart' : 'type' in spec && spec.type,
    },
  ];
}
