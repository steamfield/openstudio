/** The reader's standalone declarations for sites with only OpenChart installed. */
import type { ChartSpec, DarkMode, SequenceSpec, VizSpec } from '@opendata-ai/openchart-core';

type SupportedSpec = ChartSpec | Extract<VizSpec, { type: 'table' | 'map' }>;

interface DataOrigin {
  kind: 'opendata';
  title: string;
  datasets: string[];
  sql: string;
  params: (string | number | boolean | null)[];
  retrievedAt: string;
  url: string;
}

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
  /**
   * The query behind the rows. Its SQL and parameters can name values the author withheld, so
   * print them only when that's meant.
   */
  origin?: DataOrigin;
  /** The timed steps of an animated chart. */
  sequence?: SequenceSpec;
}

/** The OpenChart version this package was built with. */
export declare const OPENCHART_VERSION: string;

/** The file is invalid or the chart cannot be prepared. */
export declare class ProjectFormatError extends Error {}

/** A newer OpenStudio wrote a project this reader cannot open. */
export declare class NewerProjectError extends ProjectFormatError {
  readonly writtenBy?: string;
  constructor(writtenBy?: string);
}

/** The chart reads a column the author withheld. */
export declare class EmbedRefusedError extends Error {
  readonly column: string;
  constructor(column: string, options?: ErrorOptions);
}

/** A bundled boundary set could not be loaded. */
export declare class GeographyLoadError extends Error {
  readonly setName: string;
  constructor(setName: string, options?: ErrorOptions);
}

/** The chart exceeds an import limit. */
export declare class ImportRefusedError extends Error {}

/**
 * Reads a saved chart for a site build.
 * @throws NewerProjectError When the file requires a newer reader.
 * @throws ProjectFormatError When the file is invalid, its geography is unknown or the recipe fails.
 * @throws GeographyLoadError When the map's bundled boundaries cannot load.
 * @throws EmbedRefusedError When a required column is withheld.
 * @throws ImportRefusedError When the file exceeds an import limit.
 */
export declare function readChart(text: string): Promise<ReadChart>;
