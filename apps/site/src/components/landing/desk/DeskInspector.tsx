/**
 * The hero desk's inspector, drawn from the desk's state: the Chart type and
 * Refine tabs, the Title field and Highlight list under Refine, a refusal
 * line, and the Undo button with the last step's label. It owns no state;
 * every control reports to the island, which runs the operation. Its rows are
 * `[data-motion-part]`, so they follow each other in as the hero enters.
 */
import { type KeyboardEvent, type ReactNode, type RefObject, useId, useRef } from 'react';
import {
  DESK_CHART_TYPES,
  DESK_TABS,
  type DeskChartType,
  type DeskTabId,
  highlightName,
} from '../../../landing/desk';
import { tabForKey } from '../../shared/tab-keys';
import { UndoButton } from '../../shared/UndoButton';

export type DeskInspectorProps = {
  tab: DeskTabId;
  /** The chart type the project is drawn as, such as "line". */
  chartType: string;
  draft: string;
  /** True while the script shows the Title field's text as selected. */
  selecting: boolean;
  series: readonly string[];
  highlighted: readonly string[];
  refusal: string | null;
  /** The step Undo would take back, or null when there is none. */
  undoLabel: string | null;
  canUndo: boolean;
  /** The demo's Pause, Play or Replay button. */
  control: ReactNode;
  onTab: (tab: DeskTabId) => void;
  onChartType: (choice: DeskChartType) => void;
  onTitleClick: () => void;
  onDraft: (text: string) => void;
  onCommitTitle: () => void;
  onHighlight: (series: string, on: boolean) => void;
  onUndo: () => void;
};

/** The ids that tie each tab to its panel, unique per desk on the page. */
type TabIds = { tab: (tab: DeskTabId) => string; panel: (tab: DeskTabId) => string };

function useTabIds(): TabIds {
  const ids = useId();
  return { tab: (tab) => `${ids}-tab-${tab}`, panel: (tab) => `${ids}-panel-${tab}` };
}

const TAB_IDS = DESK_TABS.map((entry) => entry.id);

/** The inspector beside the desk's chart. */
export function DeskInspector(props: DeskInspectorProps) {
  const { tab, onTab, refusal, undoLabel, canUndo, onUndo, control } = props;
  const ids = useTabIds();
  const undoButton = useRef<HTMLButtonElement>(null);
  const moveTab = (event: KeyboardEvent) => {
    const next = tabForKey(TAB_IDS, tab, event.key);
    if (next === null) return;
    event.preventDefault();
    onTab(next);
    document.getElementById(ids.tab(next))?.focus();
  };
  return (
    <div className="desk-inspector">
      <div
        className="desk-tabs"
        role="tablist"
        aria-label="Inspector"
        data-motion-part
        onKeyDown={moveTab}
      >
        {DESK_TABS.map((entry) => (
          <button
            key={entry.id}
            id={ids.tab(entry.id)}
            type="button"
            role="tab"
            className="desk-tab"
            aria-selected={entry.id === tab}
            aria-controls={ids.panel(entry.id)}
            tabIndex={entry.id === tab ? 0 : -1}
            onClick={() => onTab(entry.id)}
          >
            {entry.name}
          </button>
        ))}
      </div>
      <ChartTypePanel {...props} ids={ids} />
      <RefinePanel {...props} ids={ids} undoButton={undoButton} />
      <output className="desk-refusal">{refusal}</output>
      <div className="desk-foot" data-motion-part>
        <UndoButton
          ref={undoButton}
          className="desk-undo"
          label={undoLabel}
          disabled={!canUndo}
          onUndo={onUndo}
        />
        {control}
      </div>
    </div>
  );
}

/** The Chart type list: one pressed button per type the desk offers. */
function ChartTypePanel({
  tab,
  chartType,
  onChartType,
  ids,
}: DeskInspectorProps & { ids: TabIds }) {
  return (
    <div
      id={ids.panel('chart-type')}
      role="tabpanel"
      aria-labelledby={ids.tab('chart-type')}
      className="desk-panel"
      hidden={tab !== 'chart-type'}
      data-motion-part
    >
      <fieldset className="desk-types">
        <legend className="desk-label">Chart type</legend>
        {DESK_CHART_TYPES.map((choice) => (
          <button
            key={choice.type}
            type="button"
            className="desk-type"
            aria-pressed={choice.type === chartType}
            onClick={() => onChartType(choice)}
          >
            {choice.name}
          </button>
        ))}
      </fieldset>
    </div>
  );
}

/**
 * The Refine tab: the Title field and the Highlight list. The field commits on
 * Enter and on blur, except a blur to Undo: that press takes the typed text
 * back instead, so committing it first would undo the wrong step.
 */
function RefinePanel(
  props: DeskInspectorProps & { ids: TabIds; undoButton: RefObject<HTMLButtonElement | null> },
) {
  const { tab, draft, selecting, series, highlighted, ids } = props;
  return (
    <div
      id={ids.panel('refine')}
      role="tabpanel"
      aria-labelledby={ids.tab('refine')}
      className="desk-panel"
      hidden={tab !== 'refine'}
      data-motion-part
    >
      <label className="desk-field">
        <span className="desk-label">Title</span>
        <input
          type="text"
          className="desk-input"
          value={draft}
          data-selecting={selecting ? '' : undefined}
          onClick={props.onTitleClick}
          onChange={(event) => props.onDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') props.onCommitTitle();
          }}
          onBlur={(event) => {
            if (event.relatedTarget !== props.undoButton.current) props.onCommitTitle();
          }}
        />
      </label>
      <fieldset className="desk-highlight">
        <legend className="desk-label">Highlight</legend>
        {series.map((name) => {
          const on = highlighted.includes(name);
          return (
            <label key={name} className="desk-series" data-on={on ? '' : undefined}>
              <input
                type="checkbox"
                aria-label={highlightName(name)}
                checked={on}
                onChange={(event) => props.onHighlight(name, event.target.checked)}
              />
              <span>{name}</span>
            </label>
          );
        })}
      </fieldset>
    </div>
  );
}
