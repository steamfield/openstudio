import type { JSX } from 'react';
import { TAB_LABELS, VISUALIZE_TABS, type VisualizeTab } from '../../app/routes';
import { useEditor } from '../../editor/EditorProvider';
import { Tab, TabList, TabPanel, Tabs } from '../../ui';
import { StepFooter } from '../StepFooter';
import { AnnotateTab } from './annotate/AnnotateTab';
import { ChartTypeTab } from './chart-type/ChartTypeTab';
import { LayoutTab } from './layout/LayoutTab';
import { RefineTab } from './refine/RefineTab';
import { SocialInspector, SocialScope } from './SocialInspector';

/**
 * The Visualize step: the inspector's four tabs, each holding its tab body once
 * the chart has data, then the step footer. Refine mounts only while selected so its
 * category lists do no work behind another tab or its dialogs.
 */

/** Props for {@link VisualizeStep}. */
export interface VisualizeStepProps {
  /** The selected tab. */
  tab: VisualizeTab;
  /** Called with the tab the author selects. */
  onTabChange: (tab: VisualizeTab) => void;
}

const PANELS: Record<VisualizeTab, () => JSX.Element | null> = {
  'chart-type': ChartTypeTab,
  refine: RefineTab,
  annotate: AnnotateTab,
  layout: LayoutTab,
};

const NO_DATA_COPY = 'Chart types and their settings appear here once the chart has data.';

/** The inspector's four tabs, Chart type, Refine, Annotate and Layout, then Back and Proceed. */
export function VisualizeStep({ tab, onTabChange }: VisualizeStepProps): JSX.Element {
  const { hasData, state } = useEditor();
  const { social } = state;
  return (
    <>
      {social.enabled && <SocialScope />}
      {social.enabled && social.scope === 'size' ? (
        <div className="min-h-0 flex-1 overflow-auto">
          <SocialInspector />
        </div>
      ) : (
        <Tabs value={tab} onChange={onTabChange} fill>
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
              <TabPanel key={name} id={name} fill>
                {hasData ? (
                  name !== 'refine' || tab === name ? (
                    <Panel />
                  ) : null
                ) : (
                  <p className="type-body p-3 text-muted">{NO_DATA_COPY}</p>
                )}
              </TabPanel>
            );
          })}
        </Tabs>
      )}
      <StepFooter />
    </>
  );
}
