import type { JSX } from 'react';
import { AnnotationControls, ChartControls, CompositionControl } from '../../ChartControls';
import { useEditor } from '../../editor/EditorProvider';
import { TAB_LABELS, VISUALIZE_TABS, type VisualizeTab } from '../../editor/routes';
import {
  AttributionField,
  ChromeFields,
  MotionField,
  RecommendationInspector,
} from '../../Inspector';
import type { SupportedSpec } from '../../Preview';
import { MapControls, TableControls } from '../../TableMapControls';
import { Tab, TabList, TabPanel, Tabs } from '../../ui';

/**
 * The Visualize step: the inspector's four tabs, each hosting the controls the
 * old editor built for that job. Edits go to the editor's `change` command.
 */

/** Props for {@link VisualizeStep}. */
export interface VisualizeStepProps {
  /** The selected tab. */
  tab: VisualizeTab;
  /** Called with the tab the author selects. */
  onTabChange: (tab: VisualizeTab) => void;
}

/** The chart behind `spec`, or null for a table or map. */
function chartOf(spec: SupportedSpec) {
  return 'type' in spec ? null : spec;
}

/** Re-creates the composition control when the data's columns or the chart type change. */
function compositionKey(spec: SupportedSpec): string {
  return JSON.stringify([
    spec.data[0] && Object.keys(spec.data[0]),
    'type' in spec ? spec.type : spec.mark,
  ]);
}

/** Questions, field roles and suggested compositions, then the manual composition control. */
function ChartTypePanel(): JSX.Element {
  const { state, dispatch, spec, change } = useEditor();
  return (
    <div data-legacy>
      <RecommendationInspector
        spec={spec}
        onChange={change}
        question={state.question}
        setQuestion={(question) => dispatch({ type: 'questionChanged', question })}
        roles={state.roles}
        setRoles={(roles) => dispatch({ type: 'rolesChanged', roles })}
      />
      <div className="studio-inspector-content">
        <CompositionControl key={compositionKey(spec)} spec={spec} onChange={change} />
      </div>
    </div>
  );
}

/** Axes, series and labels for a chart, or the table or map controls. */
function RefinePanel(): JSX.Element {
  const { spec, change } = useEditor();
  const chart = chartOf(spec);
  return (
    <div data-legacy>
      <div className="studio-inspector-content">
        {chart && <ChartControls chart={chart} onChange={change} annotations={false} />}
        {'type' in spec && spec.type === 'table' && <TableControls spec={spec} onChange={change} />}
        {'type' in spec && spec.type === 'map' && <MapControls spec={spec} onChange={change} />}
      </div>
    </div>
  );
}

/** The headline, context, source and methodology, then annotations for a chart. */
function AnnotatePanel(): JSX.Element {
  const { spec, change } = useEditor();
  const chart = chartOf(spec);
  return (
    <div data-legacy>
      <div className="studio-inspector-content">
        <ChromeFields spec={spec} onChange={change} />
        {chart && <AnnotationControls chart={chart} onChange={change} />}
      </div>
    </div>
  );
}

/** Motion for a chart, and the attribution line. */
function LayoutPanel(): JSX.Element {
  const { spec, change } = useEditor();
  const chart = chartOf(spec);
  return (
    <div data-legacy>
      <div className="studio-inspector-content">
        {chart && <MotionField chart={chart} onChange={change} />}
        <AttributionField spec={spec} onChange={change} />
      </div>
    </div>
  );
}

const PANELS: Record<VisualizeTab, () => JSX.Element> = {
  'chart-type': ChartTypePanel,
  refine: RefinePanel,
  annotate: AnnotatePanel,
  layout: LayoutPanel,
};

/** The inspector's four tabs, Chart type, Refine, Annotate and Layout, each hosting its panels. */
export function VisualizeStep({ tab, onTabChange }: VisualizeStepProps): JSX.Element {
  return (
    <Tabs value={tab} onChange={onTabChange}>
      <TabList aria-label="Visualize">
        {VISUALIZE_TABS.map((name) => (
          <Tab key={name} id={name}>
            {TAB_LABELS[name]}
          </Tab>
        ))}
      </TabList>
      {VISUALIZE_TABS.map((name) => {
        const Panel = PANELS[name];
        return (
          <TabPanel key={name} id={name}>
            <Panel />
          </TabPanel>
        );
      })}
    </Tabs>
  );
}
