/** Files handed to a publishing adapter. Keys are relative to the configured public root. */
import type { EmbedFolderInput, EmbedFont, EmbedManifest } from './embed-folder';
import type { StudioProject } from './project';

export interface PublishedFile {
  key: string;
  contents: Uint8Array | string;
  cache: 'shared' | 'version' | 'stable';
  contentType: string;
}

export interface VersionInput {
  publicId: string;
  version: number;
  /** Absolute URL ending in /, including /p/ for a disk installation. */
  base: string;
  manifest: EmbedManifest;
  /** Manifest paths relative to embed/, including embed.js and runtime/. */
  assets: { path: string; bytes: Uint8Array }[];
  fonts: (EmbedFont & { bundledHash?: string })[];
  fallback: EmbedFolderInput['fallback'];
  csv: (rows: NonNullable<import('./shipped-data').ShippedData['getTheData']>) => string;
  noindex: boolean;
  reportUrl?: string;
}

export interface PublishedVersion {
  files: PublishedFile[];
  url: string;
  height: number;
  title: string;
  snippets: { responsive: string; iframe: string; image: string };
}

/** Produces the public pages without writing to storage. */
export function publishedVersion(_project: StudioProject, _input: VersionInput): PublishedVersion {
  throw new Error('not implemented');
}

/** The saved inputs that change the published result. */
export function publishedFingerprint(_project: StudioProject): string {
  throw new Error('not implemented');
}
