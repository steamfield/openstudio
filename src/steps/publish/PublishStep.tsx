import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import type { ExportFormat } from '../../editor/state';
import { ReviewInspector } from '../../Inspector';
import { Button, Select, type SelectOption } from '../../ui';

/**
 * The Publish step's aside: the checks the preview reported, with a way to
 * preview each fix, and the export of the chart in its current format.
 */

const CHART_FORMAT_OPTIONS: readonly SelectOption<ExportFormat>[] = [
  { value: 'svg', label: 'SVG' },
  { value: 'png', label: 'PNG' },
  { value: 'csv', label: 'CSV' },
];
const TABLE_FORMAT_OPTIONS: readonly SelectOption<ExportFormat>[] = [
  { value: 'csv', label: 'CSV' },
];

/** The Publish aside: the checks with their count, and export. */
export function PublishStep(): JSX.Element {
  const { state, dispatch, isTable, failedChecks, exportFormat, exportAs } = useEditor();
  return (
    <div className="grid gap-4 p-4">
      <section aria-labelledby="publish-checks-heading" className="grid gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="publish-checks-heading" className="type-label-strong m-0 text-ink">
            Checks
          </h2>
          <span className="type-caption text-muted">{failedChecks} open</span>
        </div>
        <div data-legacy>
          <ReviewInspector
            diagnostics={state.diagnostics}
            onPreview={(patch) => dispatch({ type: 'fixPreviewed', patch })}
          />
        </div>
      </section>
      <Select
        label="Export format"
        options={isTable ? TABLE_FORMAT_OPTIONS : CHART_FORMAT_OPTIONS}
        value={exportFormat}
        onChange={(format) => dispatch({ type: 'exportFormatChanged', format })}
      />
      <div className="flex">
        <Button variant="primary" isDisabled={state.exporting} onPress={() => void exportAs()}>
          {state.exporting ? 'Exporting…' : 'Export'}
        </Button>
      </div>
    </div>
  );
}
