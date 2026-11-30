/** Wires the Chart type tab's sections to one refusal state. */
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { ColumnsSection } from './ColumnsSection';
import { CommitAlert } from './CommitAlert';
import { CustomChartNotice } from './CustomChartNotice';
import { Suggestions } from './Suggestions';
import { Gallery } from './TypeGallery';
import { useCommitFailure } from './useCommitFailure';

/**
 * Shows the chart type sections with shared operation commands and failures.
 * @throws Never.
 */
export function ChartTypeTab(): JSX.Element {
  const commands = useEditor();
  const { spec } = commands;
  const commit = useCommitFailure(spec);
  const props = { spec, commands, commit };
  return (
    <div className="grid">
      <CustomChartNotice />
      <ColumnsSection {...props} />
      <Suggestions {...props} />
      <Gallery {...props} />
      <CommitAlert
        failure={commit.failure}
        onApplied={commit.clear}
        onRefused={(message) => commit.attempt(() => ({ ok: false, reason: 'refused', message }))}
      />
    </div>
  );
}
