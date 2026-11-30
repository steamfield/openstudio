/** Sized image renders share the preview's mount without changing its paper or reader. */
import {
  fileName,
  type ImageOptions,
  imageSpec,
  largestScale,
  SIZE_PRESETS,
} from '@openstudio/core/export-options';
import type { StudioProject } from '@openstudio/core/project';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { mountVisualization } from '@openstudio/mount';
import { downloadBlob } from '../../shared/download';

/** Owns one off-screen mount until its measurement or export finishes, including failures. */
async function withImage<T>(
  spec: SupportedSpec,
  options: ImageOptions,
  previewWidth: number,
  read: (mounted: ReturnType<typeof mountVisualization>) => Promise<T> | T,
): Promise<T> {
  const size =
    options.size.preset === 'custom'
      ? options.size
      : SIZE_PRESETS.find(({ id }) => id === options.size.preset);
  const host = document.createElement('div');
  host.className = 'studio-chart font-chart';
  if ('type' in spec && spec.type === 'map') host.classList.add('h-map');
  host.inert = true;
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    width: `${size && 'width' in size ? size.width : previewWidth}px`,
    height: size && 'height' in size ? `${size.height}px` : '',
  });
  document.body.append(host);
  try {
    const mounted = mountVisualization(host, imageSpec(spec, options), {
      darkMode: 'off',
      reader: false,
      interaction: 'read',
    });
    try {
      await mounted.whenDrawn();
      return await read(mounted);
    } finally {
      mounted.destroy();
    }
  } finally {
    host.remove();
  }
}

/** Measures the actual layout at the chosen width, including table rows and chart chrome. */
export function measureImage(spec: SupportedSpec, options: ImageOptions, previewWidth: number) {
  return withImage(spec, options, previewWidth, (mounted) => mounted.size());
}

/** Downloads an image drawn at the requested size. Failures are reported by the caller. */
export async function exportImage(
  project: StudioProject,
  spec: SupportedSpec,
  options: ImageOptions,
  previewWidth: number,
): Promise<void> {
  await withImage(spec, options, previewWidth, async (mounted) => {
    const { width, height } = mounted.size();
    if (options.scale > largestScale(width, height)) throw new Error('The image is too large.');
    const exported = await mounted.export({ format: options.format, scale: options.scale });
    const blob =
      typeof exported === 'string' ? new Blob([exported], { type: 'image/svg+xml' }) : exported;
    const title = project.spec.chrome?.title;
    downloadBlob(
      blob,
      fileName(typeof title === 'string' ? title : (title?.text ?? ''), options.format),
    );
  });
}
