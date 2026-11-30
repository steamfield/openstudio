/** Preview width, history, route-specific guidance and the optional preview year. */
import type { JSX } from 'react';
import { Button, Field, NumberField, Segmented, type SegmentedOption, Select } from '../ui';
import { useEditor } from './EditorProvider';
import { HistoryButtons } from './HistoryButtons';
import { deskHint } from './state/selectors';

/**
 * The canvas toolbar: the preview width as a preset or in pixels, undo and
 * redo, replay and, outside Annotate for a chart over several years, the year
 * the preview runs through. It wraps at narrow widths.
 */

/** Presets are valued as strings of their width, so a custom width selects none. */
const WIDTH_PRESETS: readonly SegmentedOption<string>[] = [
  { value: '320', label: 'Phone' },
  { value: '768', label: 'Tablet' },
  { value: '1280', label: 'Desktop' },
];
const MIN_WIDTH = 280;
const MAX_WIDTH = 1600;

const YEAR_CAPTION =
  'Preview and image exports follow this year. Your complete dataset stays in the document.';

/** "Preview width": the preset segments and the pixel field, both setting the paper's maximum width. */
function WidthControls(): JSX.Element {
  const { state, dispatch } = useEditor();
  const setWidth = (width: number) => dispatch({ type: 'widthChanged', width });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="type-label text-ink-2">Preview width</span>
      <Segmented
        label="Preview width"
        options={WIDTH_PRESETS}
        value={String(state.width)}
        onChange={(preset) => setWidth(Number(preset))}
      />
      <NumberField
        label="Width in pixels"
        value={state.width}
        onChange={(width) => {
          if (width !== null) setWidth(width);
        }}
        minValue={MIN_WIDTH}
        maxValue={MAX_WIDTH}
        unit="px"
        isRequired
      />
    </div>
  );
}

/** Undo, redo and replay. */
function HistoryControls(): JSX.Element {
  const { dispatch } = useEditor();
  return (
    <div className="flex items-center gap-1">
      <HistoryButtons />
      <Button variant="ghost" onPress={() => dispatch({ type: 'replayed' })}>
        Replay
      </Button>
    </div>
  );
}

/** "Preview through year" with its caption, offered only when the chart spans several years. */
function YearControl(): JSX.Element {
  const { dispatch, years, selectedYear } = useEditor();
  const options = years.map((year) => ({ value: year, label: year }));
  return (
    <div className="min-w-0 basis-full">
      <Field label="Preview through year" layout="stack" help={YEAR_CAPTION}>
        <div className="w-28">
          <Select
            label="Preview through year"
            options={options}
            value={selectedYear ?? null}
            onChange={(year) => dispatch({ type: 'previewYearChanged', year })}
          />
        </div>
      </Field>
    </div>
  );
}

/** Whether a year filter is available on this route. */
function useShowYear(): boolean {
  const { years, route } = useEditor();
  return years.length > 1 && !(route.name === 'visualize' && route.tab === 'annotate');
}

/** Preview width, guidance, history and the preview year. @throws Never. */
export function CanvasToolbar(): JSX.Element {
  const { isChart, hasData, route } = useEditor();
  const showYear = useShowYear();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-canvas px-4 py-2">
      <WidthControls />
      <div className="ml-auto flex min-w-0 items-center gap-4">
        {isChart && hasData && <span className="type-label text-ink-2">{deskHint(route)}</span>}
        <HistoryControls />
      </div>
      {showYear && <YearControl />}
    </div>
  );
}
