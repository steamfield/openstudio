/** Assemble a publication from the saved project and this server's own reader build. */
import type { EmbedManifest } from '@openstudio/core/embed-folder';
import type { StudioProject } from '@openstudio/core/project';
import { publishedVersion } from '@openstudio/core/published-folder';
import { PublishRefusedError } from '@openstudio/library/publishing';
import { statusFor } from '@openstudio/library/wire';
import { type AssetSource, embedAsset } from '../assets';
import { sizeOf } from './inventory';
import { type RenderInputs, renderPublish } from './render';

export interface ReaderBuild extends Omit<RenderInputs, 'runtime'> {
  assets: AssetSource;
  base: string;
  reportUrl?: string;
  /** Maximum bytes for one numbered edition, excluding shared files. */
  maxVersionBytes?: number;
}

/** Load the build on demand so a server with no publish traffic never reads the runtime.
 * @throws {PublishRefusedError} When rendering or loading the build fails.
 */
export async function buildPublication(
  source: ReaderBuild,
  project: StudioProject,
  selection: { publicId: string; version: number; noindex: boolean },
) {
  try {
    const manifest: EmbedManifest = JSON.parse(
      new TextDecoder().decode(await embedAsset(source.assets, 'files.json')),
    );
    if (!/^[a-f0-9]{64}$/.test(manifest.runtime)) throw new Error('Missing embed runtime id');
    const assets = await Promise.all(
      manifest.files.map(async ({ path, bytes }) => {
        const content = await embedAsset(source.assets, path);
        if (content.byteLength !== bytes) throw new Error('The runtime changed during publication');
        return { path, bytes: content };
      }),
    );
    const { project: attached, ...rendered } = await renderPublish(project, {
      ...source,
      runtime: manifest.runtime,
    });
    const built = publishedVersion(attached, {
      ...selection,
      ...rendered,
      manifest,
      assets,
      base: source.base,
      reportUrl: source.reportUrl,
    });
    const total = built.files.reduce(
      (sum, file) => sum + (file.cache === 'version' ? sizeOf(file) : 0),
      0,
    );
    if (total > (source.maxVersionBytes ?? 50_000_000))
      throw new PublishRefusedError(
        'publish_size',
        project.geography
          ? 'This map exceeds the 50 MB publication limit. Simplify the boundaries or reduce the data.'
          : 'This chart exceeds the 50 MB publication limit. Reduce its data or fonts.',
      );
    return { built, runtime: manifest.runtime };
  } catch (cause) {
    if (statusFor(cause, { conditional: false })) throw cause;
    throw new PublishRefusedError('publish_render', undefined, { cause });
  }
}
