import {
  InspectorPanel,
  SelectRow,
  SwitchRow,
  Tabs,
  useTabIds,
  WalkthroughHistoryButton,
} from '../../../demo';
import { SuggestionRow } from '../../../demo/editor-look/SuggestionRow';
import { TypeGrid } from '../../../demo/editor-look/TypeGrid';
import { type DesignQuestion, galleryOf } from '../../../lib/studio-chart-gallery';
import type { GalleryTypeId } from '../../../lib/studio-data';
import type { StudioProject } from '../../../lib/studio-demo';
import { TABS } from './choose-a-chart-type';
import type { ChooseTypeUi } from './choose-a-chart-type-ui';
export function ChooseTypePanel({
  ui,
  project,
  undoLabel,
  refusal,
  onUi,
  onChoose,
  onValues,
  onUndo,
}: {
  ui: ChooseTypeUi;
  project: StudioProject;
  undoLabel: string | null;
  refusal: string | null;
  onUi: (ui: ChooseTypeUi) => void;
  onChoose: (id: GalleryTypeId, suggestion?: boolean) => void;
  onValues: (role: string, column: string) => void;
  onUndo: () => void;
}) {
  const ids = useTabIds<ChooseTypeUi['tab']>();
  const state = galleryOf(project, ui.question);
  return (
    <InspectorPanel title="Editor">
      <div className="flex items-center justify-between px-3 py-2">
        <button
          type="button"
          className="text-caption"
          onClick={() => onUi({ ...ui, tab: 'refine' })}
        >
          Visualize
        </button>
        <WalkthroughHistoryButton undo={undoLabel} onUndo={onUndo} />
      </div>
      <Tabs
        tabs={TABS}
        selected={ui.tab}
        onSelect={(tab) => onUi({ ...ui, tab })}
        label="Visualize"
        ids={ids}
        className="demo-tabs flex [&>button]:text-label"
        tabClassName="demo-tab"
      />
      <div
        key={ui.tab}
        role="tabpanel"
        id={ids.panel(ui.tab)}
        aria-labelledby={ids.tab(ui.tab)}
        className="max-h-[470px] overflow-auto"
        style={{ overflowAnchor: 'none' }}
      >
        {ui.tab === 'chart-type' ? (
          <div className="grid">
            <div className="grid gap-2 border-b border-line p-3">
              {state.roles.map((role) => (
                <div
                  key={role.id}
                  className="[&>div]:grid-cols-[5rem_minmax(0,1fr)] [&>div]:items-center [&>div>span]:text-label [&_button]:text-label"
                >
                  <SelectRow
                    label={role.label}
                    options={[
                      ...(role.min === 0 ? [{ value: '', label: 'None' }] : []),
                      ...role.columns.map((field) => ({ value: field, label: field })),
                    ]}
                    value={state.assignment[role.id]?.[0] ?? ''}
                    onChange={(column) => onValues(role.id, column)}
                    inert={role.id !== 'values'}
                  />
                  {role.id === 'values' ? (
                    <p className="m-0 pt-1 pl-[5.25rem] text-[11px] leading-[14px] text-muted">
                      Choose one column. Changing it replaces the current value.
                    </p>
                  ) : null}
                </div>
              ))}
              {state.smallMultiples ? (
                <div className="grid gap-3 border-t border-line pt-2 pb-3">
                  <span className="text-caption font-semibold">Small multiples</span>
                  <SwitchRow label="Small multiples" on={false} onChange={() => {}} inert />
                </div>
              ) : null}
            </div>
            <SuggestionRow
              question={ui.question}
              onQuestion={(question: DesignQuestion | undefined) => onUi({ ...ui, question })}
              tiles={state.suggestions}
              selected={state.current}
              onSelect={(id) => onChoose(id, true)}
            />
            {state.groups.map((group) => (
              <section key={group.name} className="grid gap-2 border-t border-line px-3 pt-2 pb-3">
                <h4
                  aria-level={2}
                  className="text-caption font-semibold"
                  style={{
                    margin: 0,
                    fontFamily: 'inherit',
                    fontSize: 'var(--text-label)',
                    lineHeight: '16px',
                    fontWeight: 600,
                  }}
                >
                  {group.name}
                </h4>
                <TypeGrid
                  label={group.name}
                  tiles={group.tiles}
                  selected={state.current}
                  onSelect={onChoose}
                />
              </section>
            ))}
            <p className="px-3 pb-3 text-caption text-muted">
              Notes that no longer fit the chart are removed. Undo brings them back.
            </p>
          </div>
        ) : (
          <p className="p-3 text-caption text-muted">
            Open Chart type to choose a different chart.
          </p>
        )}
        {refusal ? <p role="alert">{refusal}</p> : null}
      </div>
    </InspectorPanel>
  );
}
