/** Measures the latest image options while retaining the last completed layout. */
import type { ImageOptions } from '@openstudio/core/export-options';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { useEffect, useState } from 'react';
import { measureImage } from '../../editor/commands/image-export';
import type { EditorAction } from '../../editor/state/state';

/** Cancels obsolete renders and reports genuine measurement failures once. */
export function useImageMeasurement(
  spec: SupportedSpec,
  options: ImageOptions,
  previewWidth: number,
  enabled: boolean,
  dispatch: (action: EditorAction) => void,
) {
  const [result, setResult] = useState<{
    size: { width: number; height: number } | null;
    finished: boolean;
    failed: boolean;
    options: ImageOptions | null;
    spec: SupportedSpec | null;
    previewWidth: number;
  }>({ size: null, finished: false, failed: false, options: null, spec: null, previewWidth: 0 });
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void measureImage(spec, options, previewWidth, controller.signal).then(
      (size) => {
        if (!controller.signal.aborted)
          setResult({ size, finished: true, failed: false, options, spec, previewWidth });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setResult((previous) => ({
          ...previous,
          finished: true,
          failed: true,
          options,
          spec,
          previewWidth,
        }));
        console.error('Image measurement failed.', error);
        dispatch({ type: 'exportFailed', message: 'The image could not be made. Try again.' });
      },
    );
    return () => controller.abort();
  }, [spec, options, previewWidth, enabled, dispatch]);
  return {
    measurement: result.size,
    finished:
      result.finished &&
      result.options === options &&
      result.spec === spec &&
      result.previewWidth === previewWidth,
    current:
      !result.failed &&
      result.options === options &&
      result.spec === spec &&
      result.previewWidth === previewWidth,
  };
}
