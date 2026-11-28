import type { JSX } from 'react';
import {
  Button,
  Field,
  NumberField,
  Popover,
  Segmented,
  type SegmentedOption,
  Select,
  Switch,
} from '../ui';
import { useEditor } from './EditorProvider';

/**
 * The canvas toolbar: the preview width as a preset or in pixels, undo and
 * redo, replay, the switch for editing chart elements and, for a chart over
 * several years, the year the preview runs through. It wraps at narrow widths.
 * Below `lg` the row keeps undo, redo and replay, and the width, the edit
 * switch and the year move behind one "Preview options" popover, so the chart
 * starts near the top of a phone screen. The width controls only hide there:
 * they read the editor state, so the document's width never changes with the
 * window.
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
  const { dispatch, canUndo, canRedo, undo, redo } = useEditor();
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" icon="undo" aria-label="Undo" isDisabled={!canUndo} onPress={undo} />
      <Button variant="ghost" icon="redo" aria-label="Redo" isDisabled={!canRedo} onPress={redo} />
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

/** "Edit chart elements": turns direct editing on the chart on or off. */
function EditSwitch(): JSX.Element {
  const { state, dispatch } = useEditor();
  return (
    <Switch
      label="Edit chart elements"
      value={state.editing}
      onChange={(editing) => dispatch({ type: 'editingSet', editing })}
    />
  );
}

/** Below `lg`: the preview width, the edit switch and the year in one popover at the row's end. */
function PreviewOptions(): JSX.Element {
  const { isChart, years } = useEditor();
  return (
    <div className="ml-auto lg:hidden">
      <Popover label="Preview options" trigger={<Button variant="ghost">Preview options</Button>}>
        <div className="grid gap-4">
          <WidthControls />
          {isChart && <EditSwitch />}
          {years.length > 1 && <YearControl />}
        </div>
      </Popover>
    </div>
  );
}

/** From `lg` up only: a wrapper that adds no box of its own, so its children stay items of the row. */
const DESKTOP_ONLY_CLASSES = 'contents max-lg:hidden';

/** Preview width, undo and redo, replay, chart editing and the preview year. */
export function CanvasToolbar(): JSX.Element {
  const { isChart, years } = useEditor();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-canvas px-2 py-2 sm:px-4">
      <div className={DESKTOP_ONLY_CLASSES}>
        <WidthControls />
      </div>
      <HistoryControls />
      <div className={DESKTOP_ONLY_CLASSES}>
        {isChart && <EditSwitch />}
        {years.length > 1 && <YearControl />}
      </div>
      <PreviewOptions />
    </div>
  );
}
