/**
 * Reads a chart file saved by OpenStudio into what a site needs to draw it. This is the package's
 * public interface: sites depend on these names, so they change only with the major version.
 */

import type { DarkMode, SequenceSpec } from '@opendata-ai/openchart-core';
import type { DataOrigin } from '@openstudio/core/project-format/types';
import type { SupportedSpec } from '@openstudio/core/spec-kind';

/** A chart as a site draws it. */
export interface ReadChart {
  /** The OpenChart spec with only the rows and columns the author publishes. */
  spec: SupportedSpec;
  /** The chart in words, for a reader who can't see it. */
  alt: string;
  /** Whether a person or agent wrote `alt`. False when OpenStudio composed it from the chart. */
  altWritten: boolean;
  /** Follow the reader's device, or always light (`off`) or dark (`force`). */
  darkMode: DarkMode;
  /** The theme the chart follows. Absent when the chart carries settings of its own. */
  theme?: { id: string; name: string };
  /** The query behind the rows. It includes the SQL, so printing it publishes the SQL. */
  origin?: DataOrigin;
  /** The timed steps of an animated chart. */
  sequence?: SequenceSpec;
}

/** The OpenChart version this package was built with. Draw its specs with the same one. */
export const OPENCHART_VERSION: string = '';

/** Reads the text of a `.studio.json` file. */
export function readChart(_text: string): ReadChart {
  throw new Error('not implemented');
}
