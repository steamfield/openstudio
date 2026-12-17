/** Preview width, history, route-specific guidance and the optional preview year. */
import { SIZE_PRESETS } from '@openstudio/core/export-options';
import { CHART_HEIGHT_RANGE, minimumHeight } from '@openstudio/core/operations/layout';
import { chartOf } from '@openstudio/core/spec-kind';
import { type JSX, useId } from 'react';
import { Button, NumberField, Segmented, type SegmentedOption, Select } from '../ui';
import { useEditor } from './EditorProvider';
import { HistoryButtons } from './HistoryButtons';
import { SequenceLauncher } from './SequenceLauncher';
import { SocialHint, SocialMode, SocialToolbar } from './SocialToolbar';
import { deskHint } from './state/selectors';
import { PREVIEW_WIDTH_RANGE } from './state/state';

/**
 * The canvas toolbar over Visualize and Publish: one row of controls (the preview width as a
 * preset or in pixels, outside Annotate for a chart over several years the year the preview runs
 * through, then undo, redo and replay at the end), and under it one caption line with the desk
 * hint and the year's note. The controls wrap at narrow widths.
 */

/** Presets are valued as strings of their width, so a custom width selects none. */
/** Built from the image Size list's width presets, so choosing one there lights the same preset here. */
const WIDTH_PRESETS: readonly SegmentedOption<string>[] = SIZE_PRESETS.flatMap((preset) =>
  'width' in preset && !('height' in preset)
    ? [{ value: String(preset.width), label: preset.label }]
    : [],
);

const TABLE_HEIGHT_REASON = 'Tables grow with their rows.';

const YEAR_CAPTION =
  'Preview and image exports follow this year. Your complete dataset stays in the document.';

/** "Preview width": the preset segments and the pixel field, both setting the paper's width. */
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
      <div className="w-24">
        <NumberField
          label="Width in pixels"
          value={state.width}
          onChange={(width) => {
            if (width !== null) setWidth(width);
          }}
          minValue={PREVIEW_WIDTH_RANGE.min}
          maxValue={PREVIEW_WIDTH_RANGE.max}
          unit="px"
          isRequired
        />
      </div>
    </div>
  );
}

/** A saved height; clearing it returns to OpenChart's automatic layout. */
function HeightControls({
  draftHeight,
  reasonId,
}: {
  draftHeight?: number;
  reasonId: string;
}): JSX.Element {
  const { spec, isTable, apply } = useEditor();
  const height = draftHeight ?? ('height' in spec ? (spec.height ?? null) : null);
  return (
    <div className="flex items-center gap-2">
      <span className="type-label text-ink-2">Height</span>
      <div className={height === null ? 'relative w-24' : 'relative w-24 [&_span]:pr-8'}>
        <NumberField
          label="Chart height in pixels"
          value={height}
          onChange={(height) => apply({ name: 'layout.setHeight', input: { height } })}
          minValue={minimumHeight(chartOf(spec))}
          maxValue={CHART_HEIGHT_RANGE.max}
          step={1}
          unit={height === null ? undefined : 'px'}
          placeholder="Auto"
          isDisabled={isTable}
          aria-describedby={isTable ? reasonId : undefined}
        />
        {height !== null && !isTable && (
          <div className="absolute right-0 top-0">
            <Button
              variant="ghost"
              icon="close"
              aria-label="Clear height"
              onPress={() => apply({ name: 'layout.setHeight', input: { height: null } })}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** Undo, redo and replay. */
function HistoryControls(): JSX.Element {
  const { dispatch, state, hasData } = useEditor();
  const spec = state.history.present.spec;
  if (state.social.enabled) return <HistoryButtons />;
  const line =
    !('type' in spec) &&
    (typeof spec.mark === 'string' ? spec.mark : spec.mark.type) === 'line' &&
    spec.encoding.x?.type === 'temporal';
  return (
    <div className="flex items-center gap-1">
      <HistoryButtons />
      {(line || state.history.present.sequence) && <SequenceLauncher toolbar />}
      {hasData && !state.history.present.sequence && (
        <Button variant="ghost" onPress={() => dispatch({ type: 'replayed' })}>
          Replay
        </Button>
      )}
    </div>
  );
}

/** "Preview through year", offered only when the chart spans several years; its caption sits in the note line. */
function YearControl({ captionId }: { captionId: string }): JSX.Element {
  const { dispatch, years, selectedYear } = useEditor();
  const options = years.map((year) => ({ value: year, label: year }));
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="type-label text-ink-2">Through</span>
      <div className="w-24 shrink-0">
        <Select
          label="Preview through year"
          aria-describedby={captionId}
          options={options}
          value={selectedYear ?? null}
          onChange={(year) => dispatch({ type: 'previewYearChanged', year })}
        />
      </div>
    </div>
  );
}

/** Whether a year filter is available on this route. */
function useShowYear(): boolean {
  const { years, route } = useEditor();
  return years.length > 1 && !(route.name === 'visualize' && route.tab === 'annotate');
}

/** Preview width, guidance, history and the preview year. @throws Never. */
export function CanvasToolbar({ draftHeight }: { draftHeight?: number }): JSX.Element {
  const { isChart, isTable, hasData, route, state } = useEditor();
  const showYear = useShowYear();
  const captionId = useId();
  const reasonId = useId();
  return (
    <div className="grid min-w-0 gap-1 border-b border-line bg-canvas px-4 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <SocialMode />
        {state.social.enabled ? (
          <SocialToolbar />
        ) : (
          <>
            <WidthControls />
            <HeightControls draftHeight={draftHeight} reasonId={reasonId} />
          </>
        )}
        {showYear && <YearControl captionId={captionId} />}
        <div className="ml-auto">
          <HistoryControls />
        </div>
      </div>
      {state.social.enabled ? (
        <SocialHint />
      ) : (
        ((isChart && hasData) || showYear || isTable) && (
          <p className="type-caption flex flex-wrap gap-x-2 text-muted">
            {isChart && hasData && <span>{deskHint(route)}</span>}
            {isTable && <span id={reasonId}>{TABLE_HEIGHT_REASON}</span>}
            {showYear && (
              <span id={captionId}>
                {state.history.present.sequence
                  ? 'Steps and image exports use all years.'
                  : YEAR_CAPTION}
              </span>
            )}
          </p>
        )
      )}
    </div>
  );
}
