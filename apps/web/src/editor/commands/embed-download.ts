/** Fetches the standalone runtime and packages the published chart with its fallback. */
import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { embedDocument } from '@openstudio/core/embed-document';
import {
  DEFAULT_EMBED_WIDTH,
  type EmbedManifest,
  embedFolder,
} from '@openstudio/core/embed-folder';
import { DEFAULT_IMAGE_OPTIONS, imageFileName } from '@openstudio/core/export-options';
import type { StudioProject } from '@openstudio/core/project';
import { shippedData } from '@openstudio/core/shipped-data';
import { strToU8, zipSync } from 'fflate';
import interURL from '../../assets/InterVariable.woff2?url';
import { downloadBlob } from '../../shared/download';
import { withImage } from './image-export';

/** The editor's own runtime, resolved from its base so subpath deployments work too. */
export function embedAssetURL(path: string): string {
  return new URL(`embed/${path}`, document.baseURI).href;
}

/** A failed response names the path in the command's single error log. */
async function fetchAsset(url: string, signal: AbortSignal): Promise<Response> {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  } catch (cause) {
    throw new Error(`Could not fetch ${url}.`, { cause });
  }
}

/** Shared inputs for the zip and the local page; neither carries unpublished source data. */
export async function makeEmbedFolder(
  project: StudioProject,
  width = DEFAULT_EMBED_WIDTH,
  signal = new AbortController().signal,
  runtimeBase?: string,
) {
  // Refuse before fetching assets or drawing anything.
  embedDocument(project, { runtime: '', width });
  const manifestURL = embedAssetURL('files.json');
  const response = await fetchAsset(manifestURL, signal);
  const manifest: EmbedManifest = await response.json();
  const chart = embedDocument(project, { runtime: manifest.runtime, width });
  const assets = await Promise.all(
    manifest.files.map(async ({ path }) => ({
      path,
      bytes: new Uint8Array(await (await fetchAsset(embedAssetURL(path), signal)).arrayBuffer()),
    })),
  );
  const loader = assets.find(({ path }) => path === manifest.loader);
  if (!loader) throw new Error(`Missing ${manifest.loader} in ${manifestURL}.`);
  const font = new Uint8Array(await (await fetchAsset(interURL, signal)).arrayBuffer());
  const fallback = await withImage(
    chart.spec,
    DEFAULT_IMAGE_OPTIONS,
    width,
    signal,
    async (mounted, active) => {
      const exported = await mounted.export({ format: 'png', scale: 2 });
      active.throwIfAborted();
      if (typeof exported === 'string') throw new Error('fallback.png was not a PNG.');
      const bitmap = await createImageBitmap(exported);
      try {
        return {
          bytes: new Uint8Array(await exported.arrayBuffer()),
          width: bitmap.width / 2,
          height: bitmap.height / 2,
        };
      } finally {
        bitmap.close();
      }
    },
  ).catch((cause: unknown) => {
    throw new Error('Could not render fallback.png.', { cause });
  });
  signal.throwIfAborted();
  const shipped = shippedData(project);
  return embedFolder({
    slug: imageFileName(project, ''),
    document: chart,
    loader: loader.bytes,
    runtimeFiles: assets
      .filter(({ path }) => path.startsWith('runtime/'))
      .map(({ path, bytes }) => ({ path: path.slice('runtime/'.length), bytes })),
    fonts: [{ family: 'Inter', weight: '100 900', style: 'normal', bytes: font }],
    fallback,
    csv: chart.getTheData ? exportCSV(shipped.getTheData?.rows ?? []) : undefined,
    runtimeBase,
  });
}

/** Downloads the complete folder. The editor command reports refusals and failures. */
export async function downloadEmbed(project: StudioProject, width: number): Promise<void> {
  const folder = await makeEmbedFolder(project, width);
  const zipped = zipSync(
    Object.fromEntries(
      folder.files.map(({ path, contents }) => [
        path,
        typeof contents === 'string' ? strToU8(contents) : contents,
      ]),
    ),
  );
  downloadBlob(new Blob([zipped], { type: 'application/zip' }), imageFileName(project, 'zip'));
}
