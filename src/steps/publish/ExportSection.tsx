import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { selectActionVariant } from '../../editor/state/selectors';
import { Button, Section, Segmented } from '../../ui';
import { exportFormatOptions } from './export-formats';

/**
 * Section "Export": Segmented "Export format" over `exportFormatOptions(isTable)`,
 * valued from `exportFormat`, then the Export button. Export is primary when
 * `primaryAction` is `export`, and secondary while another button leads: the
 * notice row's "Download project", the no-data screen's "Go to Data", or none
 * while the chart cannot draw.
 */

/** The export section. */
export function ExportSection(): JSX.Element {
  const { state, dispatch, isTable, exportFormat, exportAs, primaryAction } = useEditor();
  return (
    <Section title="Export">
      <Segmented
        label="Export format"
        options={exportFormatOptions(isTable)}
        value={exportFormat}
        onChange={(format) => dispatch({ type: 'exportFormatChanged', format })}
      />
      <div className="flex">
        <Button
          variant={selectActionVariant(primaryAction, 'export')}
          isDisabled={state.exporting}
          onPress={() => void exportAs()}
        >
          {state.exporting ? 'Exporting…' : 'Export'}
        </Button>
      </div>
    </Section>
  );
}
