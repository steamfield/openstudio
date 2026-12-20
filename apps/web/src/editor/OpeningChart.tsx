/** A chart route can take several reads, including the boundaries for a saved map. */
import type { ReactNode } from 'react';
import { Opening, useOpeningExit, useOpeningStep, useOpeningSteps } from '../app/Opening';
import type { Step } from '../app/routes';
import { Brand, StudioActivity } from '../shared/Brand';
import { LoadingPlaceholder, Skeleton } from '../ui';
import { frameLayout } from './layout';
import { useLayoutPrefs } from './state/browser-settings';
import { useFrameWidth } from './useFrameWidth';

function Settings({ left }: { left: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`row-start-1 overflow-hidden border-line-strong ${left ? 'border-r' : 'border-l'}`}
    >
      <div className="flex h-9 items-center gap-4 border-b border-line px-3">
        <Skeleton className="h-3 w-1/4" />
        <Skeleton className="h-3 w-1/6" />
        <Skeleton className="h-3 w-1/5" />
      </div>
      <div className="px-3">
        <LoadingPlaceholder layout="settings" />
      </div>
    </div>
  );
}

/** On a direct link, keep the document's opening mark. Inside the app, draw
 * the editor behind its own frame and leave its library link usable. */
export function ChartOpening({ step, children }: { step: Step; children: ReactNode }) {
  const { hold, waiting } = useOpeningSteps();
  const workspace = useOpeningStep(waiting);
  const { visible, ref } = useOpeningExit(waiting && !workspace);
  return (
    <Opening.Provider value={hold}>
      {visible && (
        <div ref={ref} className="peer loading-transition absolute inset-0 z-10 bg-canvas">
          <OpeningChart step={step} />
        </div>
      )}
      <div
        inert={visible}
        aria-hidden={visible || undefined}
        className="h-full peer-[:not([data-leaving])]:invisible"
      >
        {children}
      </div>
    </Opening.Provider>
  );
}

/** Layout shared by chart navigation and the redirect from a legacy editor URL. */
export function OpeningChart({ step }: { step: Step }) {
  const layout = frameLayout({
    prefs: useLayoutPrefs(),
    frameWidth: useFrameWidth(),
    assistantOpen: false,
    step,
  });
  const data = step === 'data';
  return (
    <div className="grid h-full min-w-desk grid-rows-[auto_minmax(0,1fr)]">
      <div className="flex h-topbar items-center gap-4 border-b border-line-strong px-4">
        <Brand />
        <Skeleton className="h-3 w-48" />
      </div>
      <div
        className={`grid min-h-0 ${data ? 'grid-cols-desk' : ''}`}
        style={{ gridTemplateColumns: data ? undefined : layout.template }}
      >
        <div
          className="row-start-1 min-w-0 overflow-hidden"
          style={{ gridColumn: layout.canvasColumn }}
        >
          <div className="flex h-11 items-center gap-4 border-b border-line px-4">
            <Skeleton className="h-control w-32" />
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-control w-48" />
          </div>
          {data ? (
            <div className="grid gap-4 px-4 py-4">
              <div className="flex h-8 items-center gap-4">
                <Skeleton className="h-3 w-32" />
                <Skeleton className="h-3 w-48" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-3 w-1/3" />
              <div aria-hidden="true" className="grid grid-cols-5 gap-px bg-line">
                {Array.from({ length: 40 }, (_, i) => (
                  <div key={i} className="bg-canvas p-3">
                    <Skeleton className={i % 3 === 0 ? 'h-3 w-1/2' : 'h-3 w-2/3'} />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="h-full bg-panel p-6">
              <div className="relative mx-auto grid aspect-video w-full max-w-3xl content-start gap-3 bg-canvas p-4 ring-1 ring-line">
                <Skeleton className="h-5 w-1/2" />
                <Skeleton className="h-3 w-1/3" />
                <div className="absolute inset-0 grid place-items-center">
                  <StudioActivity label="Opening chart" />
                </div>
              </div>
            </div>
          )}
        </div>
        {data ? (
          <div className="row-start-1 border-l border-line-strong p-3">
            <Skeleton className="h-4 w-2/3" />
            <div className="grid h-60 place-items-center">
              <StudioActivity label="Opening chart" />
            </div>
            <Skeleton className="mb-3 h-3 w-1/2" />
            <div className="grid grid-cols-3 gap-2">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
          </div>
        ) : (
          layout.aside && <Settings left={layout.aside.side === 'left'} />
        )}
      </div>
    </div>
  );
}
