/**
 * Types for RFC 10 themes: the stored theme body and file, what theme operations take, and the
 * project's `theme` field that ties a chart to a theme.
 */

import type { ThemeConfig } from '@opendata-ai/openchart-core';
import type { Reserved } from '../project-format/types';

/** Dark mode as the project stores it: off (light), force (dark) or auto (the reader's device). */
export type DarkModeSetting = 'off' | 'force' | 'auto';

/**
 * The project's `theme` field. Absent means chartTheme() derives it. Unknown keys are kept as
 * written so a newer build's additions survive a round trip here.
 */
export type ChartTheme = Reserved & {
  /** The stored or built-in theme this chart follows; absent when the spec carries its own theme. */
  readonly ref?: { readonly id: string; readonly name: string };
  /** Passed to every mount. An unknown value reads as 'off' through darkModeOf and is kept as written. */
  readonly darkMode?: string;
};

/** One uploaded font file of a theme. `data` (base64 WOFF2) is present only in exported theme files. */
export interface ThemeFont {
  family: string;
  /** A CSS weight such as `400`, or a range such as `100 900` for a variable font. */
  weight: string;
  style: 'normal' | 'italic';
  /** The theme store's content hash of the file. */
  assetId: string;
  data?: string;
}

/** A theme as stored and as written to an `.theme.json` file. */
export interface StudioTheme {
  format: 'openstudio-theme';
  version: 1;
  id: string;
  name: string;
  config: ThemeConfig;
  fonts: ThemeFont[];
  /** `brand` is the publication's own line, drawn at the right of the footer in place of the attribution. */
  footer: { attribution: boolean; brand?: string };
}

/** A resolved theme, as theme.apply and withTheme take it; operations are pure, so callers resolve it. */
export type ThemeInput = Pick<StudioTheme, 'id' | 'name' | 'config' | 'footer'>;

/** The theme a new chart starts in, with the dark mode it starts at when that isn't light. */
export type StartingTheme = ThemeInput & { darkMode?: DarkModeSetting };

/** Ids of the themes that live in code. Theme stores refuse to write them. */
export const BUILT_IN_IDS = [
  'clarity',
  'broadsheet',
  'wire',
  'high-contrast',
  'studio-record',
  'studio-weekly',
  'studio-atlas',
  'studio-ledger',
  'studio-bulletin',
] as const;

/** The id of a built-in theme. */
export type BuiltInId = (typeof BUILT_IN_IDS)[number];
