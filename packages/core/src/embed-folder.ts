/**
 * Every path and its contents in a downloaded embed folder, its generated index.html and the two
 * paste-in snippets (RFC 11, "The folder"). Pure: callers fetch the files and zip the result.
 */
import type { EmbedDocument } from './embed-document';

/** The reference width when a caller has no preview width. */
export const DEFAULT_EMBED_WIDTH = 640;

/** The runtime build's `files.json`. */
export interface EmbedManifest {
  /** sha256 of runtime/ and the stylesheet. */
  runtime: string;
  loader: string;
  entry: string;
  styles: string;
  files: { path: string; bytes: number; gzip: number }[];
}

/** A font written into fonts/ and fonts.css. */
export interface EmbedFont {
  family: string;
  weight: string;
  style: string;
  bytes: Uint8Array;
}

/** What the folder is built from. */
export interface EmbedFolderInput {
  slug: string;
  document: EmbedDocument;
  /** Runtime files by path relative to runtime/, the stylesheet included. */
  runtimeFiles: { path: string; bytes: Uint8Array }[];
  loader: Uint8Array;
  fonts: EmbedFont[];
  fallback: { bytes: Uint8Array; width: number; height: number };
  /** Present only when Get the data is on. */
  csv?: string;
  /** Where index.html loads runtime.js from; defaults to "runtime/". */
  runtimeBase?: string;
  /** The site address the snippets point at; empty keeps the placeholder. */
  siteAddress?: string;
}

/** One file in the folder, its path under `<slug>/`. */
export interface EmbedFolderFile {
  path: string;
  contents: Uint8Array | string;
}

/** The folder's files and the two snippets. */
export interface EmbedFolder {
  files: EmbedFolderFile[];
  snippets: { responsive: string; iframe: string };
}

/** Builds the folder. @throws Never. */
export function embedFolder(_input: EmbedFolderInput): EmbedFolder {
  throw new Error('not implemented');
}
