/**
 * The editor's top bar, with links between steps and back to the chart library.
 */

import type { JSX } from 'react';
import { ToggleButton } from 'react-aria-components';
import { chartHash, STEP_LABELS, STEPS, type Step, stepRoute } from '../app/routes';
import { Brand } from '../shared/Brand';
import { Badge } from '../ui';
import { DocumentMenu } from './DocumentMenu';
import { useEditor } from './EditorProvider';
import { selectCheckCount, selectPublishLabel } from './state/selectors';

const BAR_CLASSES =
  'flex min-h-topbar min-w-0 items-center gap-x-4 gap-y-1 border-b border-line-strong px-4 ' +
  'col-span-full h-topbar flex-nowrap';
const STEP_LINK_CLASSES =
  'type-body-strong -mb-px inline-flex min-h-topbar items-center gap-2 border-b-2 border-transparent pt-0.5 ' +
  'text-muted no-underline transition-chrome hover:text-ink ' +
  'aria-[current=step]:border-accent aria-[current=step]:text-ink ' +
  'focus-visible:focus-ring';

/**
 * The save badge in an `<output>`, so always a polite status: a failed save's
 * alert is the notice row's, and the badge never interrupts on top of it.
 */
function SaveState(): JSX.Element {
  const { saveBadge } = useEditor();
  return (
    <output className="inline-flex">
      <Badge tone={saveBadge.tone}>{saveBadge.label}</Badge>
    </output>
  );
}

/** One step's anchor; Publish carries the failed-check count in its text and name. */
function StepLink({ step }: { step: Step }): JSX.Element {
  const { chartId, route, state, failedChecks } = useEditor();
  const showsChecks = step === 'publish' && failedChecks > 0;
  return (
    <a
      href={chartHash(chartId, stepRoute(step, state.visualizeTab))}
      aria-current={route.name === step ? 'step' : undefined}
      aria-label={showsChecks ? selectPublishLabel(failedChecks) : undefined}
      className={STEP_LINK_CLASSES}
    >
      {STEP_LABELS[step]}
      {showsChecks && <span className="type-caption">{selectCheckCount(failedChecks)}</span>}
    </a>
  );
}

/** Renders the document controls, step links and Assistant toggle. @throws Never. */
export function TopBar({
  assistantOpen,
  onToggleAssistant,
}: {
  assistantOpen: boolean;
  onToggleAssistant(): void;
}): JSX.Element {
  return (
    <header className={BAR_CLASSES}>
      <Brand />
      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
        <DocumentMenu />
        <SaveState />
      </div>
      <nav aria-label="Steps" className="flex gap-6 self-stretch mx-auto">
        {STEPS.map((step) => (
          <StepLink key={step} step={step} />
        ))}
      </nav>
      <ToggleButton
        isSelected={assistantOpen}
        onChange={onToggleAssistant}
        aria-controls="assistant"
        className="type-label inline-flex h-control items-center rounded-xs border border-transparent px-3 text-ink-2 cursor-pointer transition-chrome data-hovered:bg-panel data-hovered:text-ink data-selected:bg-panel data-selected:border-line-strong data-focus-visible:focus-ring"
      >
        Assistant
      </ToggleButton>
    </header>
  );
}
