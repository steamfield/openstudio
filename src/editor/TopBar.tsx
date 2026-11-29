/**
 * The editor's top bar, with links between steps and back to the chart library.
 */

import type { JSX } from 'react';
import { chartHash, STEP_LABELS, STEPS, type Step, stepRoute } from '../app/routes';
import { Badge } from '../ui';
import { DocumentMenu } from './DocumentMenu';
import { useEditor } from './EditorProvider';
import { selectCheckCount, selectPublishLabel } from './state/selectors';

const BAR_CLASSES =
  'flex min-h-topbar min-w-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line-strong px-4 ' +
  'lg:col-span-2 lg:h-topbar lg:flex-nowrap';
const STEP_LINK_CLASSES =
  'type-body-strong -mb-px inline-flex min-h-topbar items-center gap-2 border-b-2 border-transparent pt-0.5 ' +
  'text-muted no-underline transition-chrome hover:text-ink ' +
  'aria-[current=step]:border-accent aria-[current=step]:text-ink ' +
  'focus-visible:focus-ring';

/** The mark links back to the library, with room for the name on wider screens. */
function Brand(): JSX.Element {
  return (
    <a
      href="#/"
      className="type-body-large inline-flex min-h-11 min-w-11 items-center justify-center gap-2 tracking-brand text-ink no-underline hover:text-ink-2 focus-visible:focus-ring sm:min-h-control sm:min-w-0"
    >
      <svg viewBox="0 0 18 18" aria-hidden="true" className="size-icon">
        <rect
          x="0.5"
          y="0.5"
          width="17"
          height="17"
          fill="none"
          stroke="currentColor"
          strokeDasharray="2 2"
        />
      </svg>
      {/* The type utility sets the whole font, so the weight goes on an inner span to win. */}
      <span className="sr-only sm:hidden">All charts</span>
      <span className="hidden font-bold sm:inline">OpenStudio</span>
    </a>
  );
}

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

/** The mark and name, the document menu, the save state and the step links. */
export function TopBar(): JSX.Element {
  return (
    <header className={BAR_CLASSES}>
      <Brand />
      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
        <DocumentMenu />
        <SaveState />
      </div>
      <nav aria-label="Steps" className="flex gap-6 self-stretch lg:mx-auto">
        {STEPS.map((step) => (
          <StepLink key={step} step={step} />
        ))}
      </nav>
    </header>
  );
}
