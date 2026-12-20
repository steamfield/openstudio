/**
 * The editor's top bar, with links between steps and back to the chart library, and on the
 * signed-out demo a Sign in link that returns to this chart.
 */

import type { JSX, RefObject } from 'react';
import { chartHash, STEP_LABELS, STEPS, type Step, stepRoute } from '../app/routes';
import { useChartStore } from '../app/StoreProvider';
import { Brand } from '../shared/Brand';
import { demoEnabled } from '../store/demo-mode';
import { Badge, Button, Menu } from '../ui';
import { DocumentMenu } from './DocumentMenu';
import { useEditor } from './EditorProvider';
import { type LayoutPrefs, type PanelSide, writeLayout } from './state/browser-settings';
import { selectCheckCount, selectPublishLabel } from './state/selectors';
import { useChartProject } from './useChartProject';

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

/**
 * Whether the chart is published, on an accounts server: "Not published" or "Unpublished
 * changes", and nothing while the live version matches. Plain text, not a live region, so the
 * save badge stays the bar's one status.
 */
function PublicationState(): JSX.Element | null {
  const { publishing } = useEditor();
  if (!publishing.badge) return null;
  return (
    <Badge tone={publishing.badge === 'Unpublished changes' ? 'warning' : 'neutral'}>
      {publishing.badge}
    </Badge>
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

/**
 * Sign in for a signed-out demo visitor. The sign-in page reads the hash and lands back on it;
 * `chartHash` encodes the id, so the hash is always a plain chart path.
 */
function DemoSignIn(): JSX.Element | null {
  const { location } = useChartStore();
  const { chartId, route } = useEditor();
  if (!demoEnabled() || location.kind === 'server') return null;
  return (
    <a
      href={`/sign-in${chartHash(chartId, route)}`}
      className="type-body-strong text-ink-2 hover:text-ink hover:underline focus-visible:focus-ring"
    >
      Sign in
    </a>
  );
}

function otherSide(side: PanelSide): PanelSide {
  return side === 'left' ? 'right' : 'left';
}

/** Moves either panel to the other edge. */
function ArrangePanelsMenu({ prefs }: { prefs: LayoutPrefs }): JSX.Element {
  const assistantTo = otherSide(prefs.assistantSide);
  const inspectorTo = otherSide(prefs.inspectorSide);
  return (
    <Menu
      label="Arrange panels"
      trigger={<Button variant="ghost">Arrange panels</Button>}
      sections={[
        {
          id: 'sides',
          items: [
            {
              id: 'assistant-side',
              label: `Move assistant to the ${assistantTo}`,
              onAction: () => writeLayout({ assistantSide: assistantTo }),
            },
            {
              id: 'inspector-side',
              label: `Move inspector to the ${inspectorTo}`,
              onAction: () => writeLayout({ inspectorSide: inspectorTo }),
            },
          ],
        },
      ]}
    />
  );
}

/** Renders the document controls, step links, panel toggles and Arrange panels menu. @throws Never. */
export function TopBar({
  assistantOpen,
  onToggleAssistant,
  assistantToggleRef,
  inspectorShown,
  inspectorAvailable,
  onToggleInspector,
  prefs,
}: {
  assistantOpen: boolean;
  onToggleAssistant(): void;
  assistantToggleRef: RefObject<HTMLButtonElement | null>;
  /** The inspector is on screen (Visualize only). */
  inspectorShown: boolean;
  /** Data has no inspector and Publish's aside is that step's content, so only Visualize toggles it. */
  inspectorAvailable: boolean;
  onToggleInspector(): void;
  prefs: LayoutPrefs;
}): JSX.Element {
  const { chartId, initialProjectId } = useEditor();
  const origin = useChartProject(chartId, initialProjectId);
  return (
    <header className={BAR_CLASSES}>
      <Brand href={origin?.href} />
      <div className="flex min-w-0 items-center gap-x-2">
        {origin && (
          <>
            <a
              href={origin.href}
              className="type-body min-w-16 max-w-40 truncate text-muted hover:text-ink hover:underline focus-visible:focus-ring"
              title={origin.name}
            >
              {origin.name}
            </a>
            <span className="text-muted" aria-hidden="true">
              /
            </span>
          </>
        )}
        <div className="min-w-0 max-w-full">
          <DocumentMenu origin={origin} />
        </div>
        <SaveState />
        <PublicationState />
      </div>
      <nav aria-label="Steps" className="flex gap-6 self-stretch mx-auto">
        {STEPS.map((step) => (
          <StepLink key={step} step={step} />
        ))}
      </nav>
      <Button
        ref={assistantToggleRef}
        variant="ghost"
        isSelected={assistantOpen}
        onPress={onToggleAssistant}
        aria-controls="assistant"
      >
        Assistant
      </Button>
      <Button
        variant="ghost"
        isSelected={inspectorShown}
        isDisabled={!inspectorAvailable}
        onPress={onToggleInspector}
        aria-controls="inspector"
      >
        Inspector
      </Button>
      <ArrangePanelsMenu prefs={prefs} />
      <DemoSignIn />
    </header>
  );
}
