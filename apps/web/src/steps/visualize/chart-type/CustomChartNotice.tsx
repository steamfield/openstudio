/** The inspector notice for a chart outside the supported types. */
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Notice } from '../../../ui';

/** The notice reads the current chart from the editor. */
export type CustomChartNoticeProps = Record<never, never>;

/** Shows a neutral notice when the project's recorded type is custom. */
export function CustomChartNotice(_props: CustomChartNoticeProps = {}): JSX.Element | null {
  const { state } = useEditor();
  if (state.history.present.chartType !== 'custom') return null;
  return (
    <div className="px-3">
      <Notice title="Custom chart">
        This chart was made outside the chart types here. It draws as it is, and the Annotate and
        Layout settings work. Choose a type to get its settings.
      </Notice>
    </div>
  );
}
