/** Images are drawn by their own off-screen mount at the requested size. */
import {
  type ImageOptions,
  imageFileName,
  imageSize,
  imageSpec,
  largestScale,
  MAX_CANVAS_AREA,
} from '@openstudio/core/export-options';
import type { StudioProject } from '@openstudio/core/project';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { mountVisualization } from '@openstudio/mount';
import { downloadBlob } from '../../shared/download';

/** Owns an abortable off-screen mount; even a draw that never signals ends after ten seconds. */
export async function withImage<T>(
  spec: SupportedSpec,
  options: ImageOptions,
  previewWidth: number,
  signal: AbortSignal,
  read: (mounted: ReturnType<typeof mountVisualization>, signal: AbortSignal) => Promise<T> | T,
): Promise<T> {
  signal.throwIfAborted();
  const size = imageSize(options);
  const host = document.createElement('div');
  host.className = 'studio-chart font-chart';
  if ('type' in spec && spec.type === 'map') host.classList.add('h-map');
  host.inert = true;
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    width: `${size.width ?? Math.round(previewWidth)}px`,
    height: size.height === undefined ? '' : `${size.height}px`,
  });
  document.body.append(host);
  try {
    const mounted = mountVisualization(host, imageSpec(spec, options), {
      darkMode: 'off',
      reader: false,
      interaction: 'read',
    });
    const deadline = new AbortController();
    const active = AbortSignal.any([signal, deadline.signal]);
    const timer = setTimeout(
      () =>
        deadline.abort(
          new DOMException('Image rendering timed out after 10 seconds.', 'TimeoutError'),
        ),
      10_000,
    );
    let abort = () => {};
    const aborted = new Promise<never>((_, reject) => {
      abort = () => {
        reject(active.reason);
        mounted.destroy();
        host.remove();
      };
      active.addEventListener('abort', abort, { once: true });
    });
    try {
      return await Promise.race([
        (async () => {
          await mounted.whenDrawn();
          active.throwIfAborted();
          return read(mounted, active);
        })(),
        aborted,
      ]);
    } finally {
      clearTimeout(timer);
      active.removeEventListener('abort', abort);
      mounted.destroy();
    }
  } finally {
    host.remove();
  }
}

/** Table export uses OpenChart's static layout, whose height differs from the live table's. */
export async function imageDimensions(
  mounted: ReturnType<typeof mountVisualization>,
  signal: AbortSignal,
) {
  if (mounted.kind !== 'table') return mounted.size();
  const exported = await mounted.export({ format: 'svg', scale: 1 });
  signal.throwIfAborted();
  const contents = typeof exported === 'string' ? exported : await exported.text();
  const svg = new DOMParser().parseFromString(contents, 'image/svg+xml').querySelector('svg');
  const bounds = svg?.viewBox.baseVal;
  if (
    !bounds ||
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height) ||
    bounds.width <= 0 ||
    bounds.height <= 0
  )
    throw new Error('The exported table SVG has no finite, positive viewBox size.');
  return { width: bounds.width, height: bounds.height };
}

/** Measures the actual layout at the chosen width, including table rows and chart chrome. */
export function measureImage(
  spec: SupportedSpec,
  options: ImageOptions,
  previewWidth: number,
  signal: AbortSignal,
) {
  return withImage(spec, options, previewWidth, signal, (mounted, signal) =>
    imageDimensions(mounted, signal),
  );
}

/** Downloads an image drawn at the requested size. Failures are reported by the caller. */
export async function exportImage(
  project: StudioProject,
  spec: SupportedSpec,
  options: ImageOptions,
  previewWidth: number,
): Promise<void> {
  await withImage(
    spec,
    options,
    previewWidth,
    new AbortController().signal,
    async (mounted, signal) => {
      const { width, height } = await imageDimensions(mounted, signal);
      const maximum = options.format === 'svg' ? 3 : largestScale(width, height);
      if (options.format !== 'svg' && options.scale > maximum)
        throw new Error(
          `Image ${width} by ${height} at ${options.scale}x exceeds the ${MAX_CANVAS_AREA} pixel limit. Largest available scale: ${maximum}x.`,
        );
      const exported = await mounted.export({
        format: options.format,
        scale: options.format === 'svg' ? 1 : options.scale,
      });
      signal.throwIfAborted();
      const blob =
        typeof exported === 'string' ? new Blob([exported], { type: 'image/svg+xml' }) : exported;
      downloadBlob(blob, imageFileName(project, options.format));
    },
  );
}
