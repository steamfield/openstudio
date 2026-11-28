import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Section, Segmented } from '../../ui';
import { exportFormatOptions } from './checks';

/**
 * Section "Export": Segmented "Export format" over `exportFormatOptions(isTable)`,
 * valued from `exportFormat`, then the Export button. Export is the screen's
 * primary, and steps down to secondary while `saveIsFailing` (a failed save, or the pending
 * state while its notice shows), when the notice row has its own primary
 * "Download project".
 */

/** The export section. */
export function ExportSection(): JSX.Element {
  const { state, dispatch, isTable, exportFormat, exportAs, saveIsFailing } = useEditor();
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
          variant={saveIsFailing ? 'secondary' : 'primary'}
          isDisabled={state.exporting}
          onPress={() => void exportAs()}
        >
          {state.exporting ? 'Exporting…' : 'Export'}
        </Button>
      </div>
    </Section>
  );
}
