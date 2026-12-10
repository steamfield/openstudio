/** Measures the latest image options while retaining the last completed layout. */
import { ProjectFormatError } from '@openstudio/core/errors';
import type { ImageOptions } from '@openstudio/core/export-options';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import type { exportDarkMode } from '@openstudio/core/theme/dark-mode';
import { useEffect, useState } from 'react';
import { measureImage } from '../../editor/commands/image-export';
import { useEditor } from '../../editor/EditorProvider';

/** Cancels obsolete renders and reports genuine measurement failures once. */
export function useImageMeasurement(
  spec: SupportedSpec,
  options: ImageOptions,
  previewWidth: number,
  darkMode: ReturnType<typeof exportDarkMode>,
  enabled: boolean,
) {
  const { themeFonts } = useEditor();
  const [result, setResult] = useState<{
    size: { width: number; height: number } | null;
    finished: boolean;
    failed: boolean;
    error?: string;
    options: ImageOptions | null;
    spec: SupportedSpec | null;
    previewWidth: number;
    darkMode: typeof darkMode | null;
    fonts: typeof themeFonts;
  }>({
    size: null,
    finished: false,
    failed: false,
    options: null,
    spec: null,
    previewWidth: 0,
    darkMode: null,
    fonts: null,
  });
  useEffect(() => {
    if (!enabled || !themeFonts) return;
    const controller = new AbortController();
    void measureImage(spec, options, previewWidth, controller.signal, {
      darkMode,
      fonts: themeFonts.fonts,
    }).then(
      (size) => {
        if (!controller.signal.aborted)
          setResult({
            size,
            finished: true,
            failed: false,
            error: undefined,
            options,
            spec,
            previewWidth,
            darkMode,
            fonts: themeFonts,
          });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setResult((previous) => ({
          ...previous,
          finished: true,
          failed: true,
          error:
            error instanceof ProjectFormatError
              ? undefined
              : "The image couldn't be made. Try again, or export SVG.",
          options,
          spec,
          previewWidth,
          darkMode,
          fonts: themeFonts,
        }));
        // A refusal (a map whose boundaries are not attached) leaves the image unmeasured and the
        // button on: pressing it shows the sentence, so it is not announced twice on open.
        if (error instanceof ProjectFormatError) return;
        console.error('Image measurement failed.', error);
      },
    );
    return () => controller.abort();
  }, [spec, options, previewWidth, enabled, darkMode, themeFonts]);
  return {
    measurement: result.size,
    clearError: () => setResult((previous) => ({ ...previous, error: undefined })),
    error: result.options === options && result.spec === spec ? result.error : undefined,
    finished:
      result.finished &&
      result.options === options &&
      result.spec === spec &&
      result.previewWidth === previewWidth &&
      result.darkMode === darkMode &&
      themeFonts !== null &&
      result.fonts === themeFonts,
    current:
      !result.failed &&
      result.options === options &&
      result.spec === spec &&
      result.previewWidth === previewWidth &&
      result.darkMode === darkMode &&
      themeFonts !== null &&
      result.fonts === themeFonts,
  };
}
