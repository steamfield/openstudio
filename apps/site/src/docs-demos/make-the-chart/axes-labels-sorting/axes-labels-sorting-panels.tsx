/** The controls W9 uses; other settings stay in the editor. */
import type { ReactNode } from 'react';
import {
  DraftField,
  InertControl,
  InspectorPanel,
  SegmentedRow,
  SelectRow,
  SwitchRow,
  Tabs,
  useTabIds,
  WalkthroughHistoryButton,
} from '../../../demo';
import type { OperationCall, StudioProject } from '../../../lib/studio-demo';
import { axisTitle, valuesOf } from './axes-labels-sorting-project';
import type { AxesUi, Section } from './axes-labels-sorting-ui';

const BASELINES = [
  { value: 'auto', label: 'Automatic for this chart' },
  { value: 'true', label: 'Include zero' },
  { value: 'false', label: 'Fit the observations' },
] as const;
const ORDERS = [
  { value: 'data', label: 'Data' },
  { value: 'value', label: 'Value' },
  { value: 'name', label: 'Name' },
  { value: 'manual', label: 'By hand' },
] as const;
const TABS = [
  { id: 'chart-type', name: 'Chart type' },
  { id: 'refine', name: 'Refine' },
  { id: 'annotate', name: 'Annotate' },
  { id: 'layout', name: 'Layout' },
] as const;
type Props = {
  project: StudioProject;
  ui: AxesUi;
  draft: { key: string; text: string } | null;
  undo: string | null;
  onUndo: () => void;
  onSection: (section: Section) => void;
  onDraft: (key: string, text: string) => void;
  onCommit: (key: string) => void;
  onApply: (call: OperationCall) => void;
};
function RefineSection({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="demo-field border-line border-t pt-3">
      <button type="button" className="walkthrough-section" aria-expanded={open} onClick={onToggle}>
        {title}
      </button>
      {open ? <div className="grid gap-3">{children}</div> : null}
    </div>
  );
}
export function AxesPanel(props: Props) {
  const { project, ui, onSection, onApply } = props;
  const values = valuesOf(project);
  const ids = useTabIds<(typeof TABS)[number]['id']>();
  const toggle = (section: Section) => () => onSection(ui.section === section ? 'none' : section);
  return (
    <InspectorPanel title="Editor">
      <div className="walkthrough-toolbar">
        <WalkthroughHistoryButton undo={props.undo} onUndo={props.onUndo} />
      </div>
      <InertControl>
        {(inert) => (
          <div {...inert}>
            <Tabs
              tabs={TABS}
              selected="refine"
              onSelect={() => {}}
              label="Visualize"
              ids={ids}
              className="demo-tabs"
              tabClassName="demo-tab"
            />
          </div>
        )}
      </InertControl>
      <div
        role="tabpanel"
        id={ids.panel('refine')}
        aria-labelledby={ids.tab('refine')}
        className="grid gap-3"
      >
        {(['x', 'y'] as const).map((axis) => (
          <RefineSection
            key={axis}
            title={axis === 'x' ? 'Horizontal axis' : 'Vertical axis'}
            open={ui.section === axis}
            onToggle={toggle(axis)}
          >
            <DraftField
              field={axis}
              label={`${axis.toUpperCase()} axis title`}
              displayLabel="Title"
              value={axisTitle(project, axis)}
              draft={props.draft?.key === axis ? props.draft.text : null}
              disabled={false}
              onDraft={(text) => props.onDraft(axis, text)}
              onCommit={() => props.onCommit(axis)}
            />
            {axis === values.valueAxis ? (
              <SelectRow
                label="Zero baseline"
                displayLabel="Baseline"
                options={BASELINES}
                value={values.zero}
                onChange={(choice) =>
                  onApply({ name: 'axis.setZeroBaseline', input: { axis, choice } })
                }
              />
            ) : null}
          </RefineSection>
        ))}
        <RefineSection title="Labels" open={ui.section === 'labels'} onToggle={toggle('labels')}>
          <SwitchRow
            label="Show values"
            on={values.shown}
            onChange={(on) =>
              onApply({ name: 'labels.setDataLabels', input: { choice: on ? 'all' : 'none' } })
            }
          />
        </RefineSection>
        <RefineSection title="Sorting" open={ui.section === 'sorting'} onToggle={toggle('sorting')}>
          <span className="demo-label">Order</span>
          <SegmentedRow
            legend={values.vertical ? 'Column order' : 'Bar order'}
            options={ORDERS}
            value={values.by}
            onChange={(by) =>
              onApply({
                name: 'sorting.setOrder',
                input: {
                  axis: values.categoryAxis,
                  by,
                  descending: by === 'value',
                  ...(by === 'manual' ? { order: values.order } : {}),
                },
              })
            }
          />
          <ol
            aria-label={`${values.vertical ? 'Column' : 'Bar'} order, ${values.vertical ? 'left' : 'top'} first`}
            className="text-caption divide-line divide-y"
          >
            {values.order.map((name) => (
              <li key={name} className="py-1">
                {name}
              </li>
            ))}
          </ol>
          <p className="demo-hint">
            Drag a handle to reorder. With the keyboard: Enter, then the arrow keys, then Enter.
          </p>
          <p className="demo-hint">Try this in the editor.</p>
        </RefineSection>
      </div>
    </InspectorPanel>
  );
}
