import type { JSX } from 'react';
import { Badge } from '../ui';
import { DocumentMenu } from './DocumentMenu';
import { useEditor } from './EditorProvider';
import { formatRoute, STEP_LABELS, STEPS, type Step, stepRoute } from './routes';
import { selectPublishLabel } from './selectors';

/**
 * The top bar: the placeholder mark and product name, the document menu, the
 * save state and the step links. It wraps onto more lines below `lg`. Steps are
 * plain anchors so the browser pushes each one onto its history.
 */

const BAR_CLASSES =
  'flex min-h-topbar min-w-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line-strong px-4 ' +
  'lg:col-span-2 lg:h-topbar lg:flex-nowrap';
const STEP_LINK_CLASSES =
  'type-body-strong -mb-px inline-flex min-h-topbar items-center gap-2 border-b-2 border-transparent pt-0.5 ' +
  'text-muted no-underline transition-colors duration-fast ease-out hover:text-ink ' +
  'aria-[current=step]:border-accent aria-[current=step]:text-ink ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/** The placeholder for the OpenChart mark and the product name. */
function Brand(): JSX.Element {
  return (
    <span className="type-body-large inline-flex items-center gap-2 tracking-brand text-ink">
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
      <span className="font-bold">OpenStudio</span>
    </span>
  );
}

/** The save badge, announced politely, or as an alert when the draft is not saved. */
function SaveState(): JSX.Element {
  const { saveBadge } = useEditor();
  return (
    <span role={saveBadge.tone === 'danger' ? 'alert' : 'status'} className="inline-flex">
      <Badge tone={saveBadge.tone}>{saveBadge.label}</Badge>
    </span>
  );
}

/** The visible count beside "Publish", such as "2 checks". */
function checkCount(failedChecks: number): string {
  return `${failedChecks} ${failedChecks === 1 ? 'check' : 'checks'}`;
}

/** One step's anchor; Publish carries the failed-check count in its text and name. */
function StepLink({ step }: { step: Step }): JSX.Element {
  const { route, state, failedChecks } = useEditor();
  const showsChecks = step === 'publish' && failedChecks > 0;
  return (
    <a
      href={formatRoute(stepRoute(step, state.visualizeTab))}
      aria-current={route.name === step ? 'step' : undefined}
      aria-label={showsChecks ? selectPublishLabel(failedChecks) : undefined}
      className={STEP_LINK_CLASSES}
    >
      {STEP_LABELS[step]}
      {showsChecks && <span className="type-caption">{checkCount(failedChecks)}</span>}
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
