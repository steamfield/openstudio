/** TableSettings and TableColumnSection chrome. Edits belong to the hook. */
import type { ReactNode } from 'react';
import {
  InertControl,
  InspectorPanel,
  SegmentedRow,
  SelectRow,
  ShowAsRow,
  Tabs,
  useTabIds,
  WalkthroughHistoryButton,
} from '../../../demo';
import type { OperationCall, StudioProject } from '../../../lib/studio-demo';
import { showAsOf, showAsOptions, tableOf } from './tables-project';
import { CHOOSE_TABLE, COLUMN, type ShowAs } from './tables-script';
import type { TablesUi } from './tables-ui';

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange?: (value: boolean) => void;
}) {
  const control = (props = {}) => (
    <label className="flex h-control items-center gap-2 text-sm">
      <input
        {...props}
        type="checkbox"
        checked={checked}
        className="accent-ink size-icon"
        onChange={(event) => onChange?.(event.target.checked)}
      />
      {label}
    </label>
  );
  return onChange ? control() : <InertControl>{control}</InertControl>;
}
function Section({
  title,
  open = true,
  onToggle,
  children,
}: {
  title: string;
  open?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}) {
  return (
    <section className="border-line border-t" aria-label={title}>
      <button
        type="button"
        className="walkthrough-section min-h-8 w-full"
        aria-expanded={open}
        onClick={onToggle}
        aria-disabled={!onToggle || undefined}
        title={!onToggle ? 'Try this in the editor.' : undefined}
      >
        <svg aria-hidden="true" viewBox="0 0 256 256" className="size-icon" fill="currentColor">
          <path d={open ? 'm48 96 80 80 80-80Z' : 'm96 48 80 80-80 80Z'} />
        </svg>
        {title}
      </button>
      {open ? <div className="grid gap-3 py-3">{children}</div> : null}
    </section>
  );
}
const noop = () => {};
const TABS = [
  { id: 'chart-type', name: 'Chart type' },
  { id: 'refine', name: 'Refine' },
] as const;
export function TablesPanel({
  project,
  ui,
  undo,
  onUndo,
  onUi,
  onApply,
  onShowAs,
}: {
  project: StudioProject;
  ui: TablesUi;
  undo: string | null;
  onUndo: () => void;
  onUi: (ui: TablesUi) => void;
  onApply: (call: OperationCall) => void;
  onShowAs: (value: ShowAs) => void;
}) {
  const ids = useTabIds<TablesUi['tab']>();
  const spec = tableOf(project);
  const options = spec ? showAsOptions(project) : [];
  const pagination = spec?.pagination;
  const pageSize =
    typeof pagination === 'object' ? String(pagination.pageSize) : pagination ? '25' : '0';
  return (
    <InspectorPanel title="Editor">
      <nav aria-label="Steps" className="demo-tabs">
        {['Data', 'Visualize', 'Publish'].map((name) => (
          <InertControl key={name}>
            {(props) => (
              <a
                {...props}
                href={`/app/#/${name.toLowerCase()}`}
                aria-current={name === 'Visualize' ? 'step' : undefined}
              >
                {name}
              </a>
            )}
          </InertControl>
        ))}
      </nav>
      <div className="walkthrough-toolbar">
        <WalkthroughHistoryButton undo={undo} onUndo={onUndo} />
      </div>
      <Tabs
        tabs={TABS}
        selected={ui.tab}
        onSelect={(tab) => onUi({ ...ui, tab })}
        label="Visualize"
        ids={ids}
        className="demo-tabs"
        tabClassName="desk-tab"
      />
      <div role="tabpanel" id={ids.panel(ui.tab)} aria-labelledby={ids.tab(ui.tab)}>
        {ui.tab === 'chart-type' ? (
          <>
            <h3>Tables and maps</h3>
            <table aria-label="Tables and maps">
              <tbody>
                <tr
                  aria-label="Table"
                  aria-selected={!!spec}
                  tabIndex={0}
                  className="text-sm"
                  onClick={() => onApply(CHOOSE_TABLE)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onApply(CHOOSE_TABLE);
                    }
                  }}
                >
                  <td>
                    <button
                      type="button"
                      className={`border-line hover:bg-panel grid h-28 w-24 cursor-pointer gap-2 rounded-xs border p-2 text-left ${spec ? 'border-accent' : ''}`}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 88 60"
                        className="w-full"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M10 12h68 M10 24h68 M10 36h68 M10 48h44" />
                      </svg>
                      Table
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </>
        ) : spec ? (
          <>
            <Section
              title="Table columns & reading"
              open={ui.readingOpen}
              onToggle={() => onUi({ ...ui, readingOpen: !ui.readingOpen })}
            >
              <Check
                label="Let readers search"
                checked={!!spec.search}
                onChange={(search) => onApply({ name: 'table.setSearch', input: { search } })}
              />
              <SelectRow
                label="Rows per page"
                value={pageSize}
                options={[
                  { value: '0', label: 'All rows' },
                  ...['5', '10', '25', '50'].map((value) => ({ value, label: value })),
                ]}
                onChange={(value) =>
                  onApply({ name: 'table.setRowsPerPage', input: { rowsPerPage: Number(value) } })
                }
              />
              <SelectRow
                label="Phone layout"
                value={spec.mobileLayout ?? 'cards'}
                options={[
                  { value: 'priority', label: 'Priority columns + details' },
                  { value: 'cards', label: 'Cards' },
                  { value: 'scroll', label: 'Horizontal scroll' },
                ]}
                onChange={noop}
                inert
              />
              <SelectRow
                label="Default sort"
                value={spec.sort?.column ?? ''}
                options={[
                  { value: '', label: 'Data order' },
                  ...spec.columns.map((c) => ({ value: c.key, label: c.label ?? c.key })),
                ]}
                onChange={noop}
                inert
              />
              <Check label="Sticky first column" checked={!!spec.stickyFirstColumn} />
              <Check label="Totals row" checked={!!spec.totalRow} />
            </Section>
            {ui.column ? (
              <Section title={COLUMN}>
                <div className="flex justify-end">
                  <InertControl>
                    {(props) => (
                      <button
                        {...props}
                        type="button"
                        aria-label="Close column settings"
                        className="demo-option"
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 256 256"
                          className="size-icon"
                          fill="currentColor"
                        >
                          <path d="m72 61 56 56 56-56 11 11-56 56 56 56-11 11-56-56-56 56-11-11 56-56-56-56Z" />
                        </svg>
                      </button>
                    )}
                  </InertControl>
                </div>
                <label className="grid gap-1 text-caption text-ink-2">
                  Column heading
                  <input
                    className="demo-input"
                    value={COLUMN}
                    readOnly
                    aria-disabled="true"
                    title="Try this in the editor."
                  />
                </label>
                <ShowAsRow value={showAsOf(project)} options={options} onChange={onShowAs} />
                <SegmentedRow
                  legend="Alignment"
                  value="auto"
                  options={[
                    { value: 'auto', label: 'Automatic' },
                    { value: 'left', label: 'Left' },
                    { value: 'center', label: 'Center' },
                    { value: 'right', label: 'Right' },
                  ]}
                  onChange={noop}
                  inert
                />
                <label className="grid gap-1 text-caption text-ink-2">
                  Width
                  <input
                    type="number"
                    className="demo-input"
                    value=""
                    readOnly
                    aria-disabled="true"
                    title="Try this in the editor."
                  />
                  <span>Leave empty for automatic.</span>
                </label>
                <SelectRow
                  label="Number format"
                  value="auto"
                  options={[{ value: 'auto', label: 'Automatic' }]}
                  onChange={noop}
                  inert
                />
                <SelectRow
                  label="Mobile priority"
                  value="2"
                  options={[
                    { value: '1', label: 'Essential · always visible' },
                    { value: '2', label: 'Supporting' },
                    { value: '3', label: 'Secondary · details' },
                  ]}
                  onChange={noop}
                  inert
                />
                <Check label="Allow sorting" checked />
              </Section>
            ) : null}
            <Section title="Columns">
              {spec.columns.map((c) => (
                <div key={c.key} className="flex items-center justify-between text-sm">
                  <Check label={`Show ${c.label ?? c.key}`} checked />
                  <InertControl>
                    {(props) => (
                      <button {...props} type="button">
                        {c.label ?? c.key}
                      </button>
                    )}
                  </InertControl>
                  <span className="text-muted">
                    {c.key === COLUMN
                      ? options.find((o) => o.value === showAsOf(project))?.label
                      : 'Text'}
                  </span>
                </div>
              ))}
            </Section>
          </>
        ) : null}
      </div>
    </InspectorPanel>
  );
}
