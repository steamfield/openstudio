/** Render a frozen batch one frame at a time and hand off only a complete result. */
import { ProjectFormatError } from '@openstudio/core/errors';
import { imageTitle } from '@openstudio/core/export-options';
import { requireCurrentRows } from '@openstudio/core/preparation';
import type { StudioProject } from '@openstudio/core/project';
import { socialFiles } from '@openstudio/core/social-files';
import { resolveSocialSpec } from '@openstudio/core/social-layout';
import type { SocialTarget } from '@openstudio/core/social-sizes';
import { type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import { type Zippable, zip } from 'fflate';
import { downloadBlob } from '../../shared/download';
import { selectImageSource } from '../state/selectors';
import type { CommandDeps } from './commands';
import { reportExport } from './downloads';
import type { ImageRender } from './image-export';
import { renderSocialPng } from './social-render';

const MAX_BYTES = 64 * 1024 * 1024;

/** Both the preview and download always include exactly this target's adjustments.
 * @throws ProjectFormatError for a frame that cannot be delivered. Aborts propagate.
 */
export async function socialPng(
  project: StudioProject,
  source: SupportedSpec,
  target: SocialTarget,
  render: ImageRender,
  signal: AbortSignal,
  smallText?: (message: string) => void,
) {
  requireCurrentRows(project);
  if (!source.data.length || tableOf(source))
    throw new ProjectFormatError('Choose a chart or map with data.');
  const layout = project.socialLayouts?.find((l) => l.target.id === target.id);
  const spec = layout ? resolveSocialSpec(source, layout) : source;
  return renderSocialPng(spec, target, render, signal, layout, smallText);
}

function archive(entries: Zippable, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<Blob>((resolve, reject) => {
    const abort = () => {
      stop();
      reject(signal.reason);
    };
    const stop = zip(entries, { level: 0 }, (error, bytes) => {
      signal.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }));
    });
    signal.addEventListener('abort', abort, { once: true });
  });
}

/** Shares the editor export lock and its chart lifetime. */
export function downloadSocial(
  deps: CommandDeps,
  catalog: readonly SocialTarget[],
  render: ImageRender,
  controller: AbortController,
  progress: (text: string) => void,
) {
  const state = deps.getState();
  const project = state.history.present;
  const signal = AbortSignal.any([deps.chartExports.signal, controller.signal]);
  const check = () => {
    const now = deps.getState();
    if (
      now.history.present !== project ||
      now.previewYear !== state.previewYear ||
      now.social !== state.social ||
      now.access !== 'owner' ||
      now.routeStep !== 'publish'
    )
      controller.abort();
    signal.throwIfAborted();
  };
  return reportExport(
    deps,
    async () => {
      check();
      if (!state.social.enabled) throw new ProjectFormatError('Choose Social sizes first.');
      const { files, name } = socialFiles(
        imageTitle(project),
        catalog,
        state.social.checkedIds ?? [],
      );
      const source = selectImageSource(state);
      const entries: Zippable = {};
      let bytes = 0;
      for (const [index, { target, filename }] of files.entries()) {
        check();
        progress(`Rendering ${index + 1} of ${files.length} · ${target.name}`);
        try {
          const blob = await socialPng(project, source, target, render, signal);
          check();
          bytes += blob.size;
          if (bytes > MAX_BYTES)
            throw new ProjectFormatError(
              'The download exceeds 64 MiB. Choose fewer or smaller sizes.',
            );
          if (files.length === 1) {
            downloadBlob(blob, name);
            return;
          }
          entries[filename] = new Uint8Array(await blob.arrayBuffer());
        } catch (cause) {
          if (cause instanceof ProjectFormatError && !cause.message.includes(target.name))
            throw new ProjectFormatError(`${target.name} · ${cause.message}`, { cause });
          throw cause;
        }
      }
      check();
      progress('Making ZIP…');
      const result = await archive(entries, signal);
      check();
      downloadBlob(result, name);
    },
    'Download started.',
    'social',
    signal,
  );
}
