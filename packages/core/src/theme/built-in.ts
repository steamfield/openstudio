/** The four themes that live in code: Clarity, Broadsheet, Wire and High contrast. */

import type { ThemeConfig } from '@opendata-ai/openchart-core';
import type { StudioTheme } from './types';

/** A frozen copy of OpenChart 9.6.1's `clarity`, so charts made with it keep reading as Clarity. */
export const CLARITY_SNAPSHOT: Readonly<ThemeConfig> = Object.freeze({});

/** The built-in themes, in BUILT_IN_IDS order. */
export const BUILT_IN_THEMES: readonly StudioTheme[] = [];

/** The built-in theme with this id, if any. */
export function builtInTheme(_id: string): StudioTheme | undefined {
  throw new Error('not implemented');
}
