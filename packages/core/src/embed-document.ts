/**
 * The chart document an embed page carries inline: the project's spec with only the shipped rows
 * and columns, its alt text and dark mode (RFC 11, "The folder").
 */
import type { DarkMode } from '@opendata-ai/openchart-core';
import type { StudioProject } from './project';
import type { SupportedSpec } from './spec-kind';

/** What an embed page reads. */
export interface EmbedDocument {
  format: 'openstudio-embed';
  version: 1;
  /** The runtime hash from the build manifest. */
  runtime: string;
  title: string;
  alt: string;
  spec: SupportedSpec;
  darkMode: DarkMode;
  /** The reference width the fallback image was drawn at. */
  width: number;
  getTheData: boolean;
}

/** Inputs the project does not hold. */
export interface EmbedDocumentInput {
  runtime: string;
  width: number;
}

/** The project's published columns leave out a column the spec reads. */
export class EmbedRefusedError extends Error {
  readonly column: string;
  constructor(column: string) {
    super(
      `The chart reads the ${column} column, which is not published. Publish it, or publish the columns the chart reads.`,
    );
    this.name = 'EmbedRefusedError';
    this.column = column;
  }
}

/**
 * Builds the embed document from the project's spec (not the preview-year spec) and shipped data.
 * @throws {EmbedRefusedError} When an explicit published column list omits a column the spec reads.
 */
export function embedDocument(_project: StudioProject, _input: EmbedDocumentInput): EmbedDocument {
  throw new Error('not implemented');
}

/**
 * Parses an embed document from the page's inline JSON.
 * @throws {Error} When the JSON is malformed, the format is wrong or the version is newer.
 */
export function readEmbedDocument(_json: string): EmbedDocument {
  throw new Error('not implemented');
}
