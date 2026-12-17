/** Measures the latest image options while retaining the last completed layout. */
import { ProjectFormatError } from '@openstudio/core/errors';
import type { ImageOptions } from '@openstudio/core/export-options';
import { type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import type { exportDarkMode } from '@openstudio/core/theme/dark-mode';
import { useEffect, useState } from 'react';
import type { ExportFailure } from '../../editor/commands/downloads';
import { type ImageMeasurement, measureImage } from '../../editor/commands/image-export';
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
    size: ImageMeasurement | null;
    finished: boolean;
    failed: boolean;
    error?: ExportFailure;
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
              ? tableOf(spec)
                ? { tone: 'warning', message: error.message }
                : undefined
              : {
                  tone: 'danger',
                  message: "The image couldn't be made. Try again, or export SVG.",
                },
          options,
          spec,
          previewWidth,
          darkMode,
          fonts: themeFonts,
        }));
        // Unattached maps still explain the refusal on press. A table needs a verified proof.
        if (error instanceof ProjectFormatError) return;
        console.error('Image measurement failed.', error);
      },
    );
    return () => controller.abort();
  }, [spec, options, previewWidth, enabled, darkMode, themeFonts]);
  const finished =
    enabled &&
    result.finished &&
    result.options === options &&
    result.spec === spec &&
    result.previewWidth === previewWidth &&
    result.darkMode === darkMode &&
    themeFonts !== null &&
    result.fonts === themeFonts;
  const current = finished && !result.failed;
  return {
    // Keep the last chart caption while measuring, but never promise a stale table.
    measurement: !current && (tableOf(spec) || result.size?.table) ? null : result.size,
    clearError: () => setResult((previous) => ({ ...previous, error: undefined })),
    error: finished ? result.error : undefined,
    finished,
    current,
  };
}
