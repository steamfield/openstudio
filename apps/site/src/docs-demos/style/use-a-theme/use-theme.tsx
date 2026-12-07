import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  chartHeightStyle,
  type DemoCheckpoint,
  type DemoScript,
  type DemoTiming,
  playCalls,
  useDemo,
  useDemoProject,
  useLiveChart,
  useMediaQuery,
} from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { demoContext, specFor } from '../../../lib/studio-demo';
import { builtInThemes } from '../../../lib/studio-themes';
import { END_CALLS, END_UI, THEME_ID, THEME_SCRIPT } from './use-a-theme';
import { ThemePanel } from './use-a-theme-panels';
import { start, themeState } from './use-a-theme-project';
import { START_UI, type ThemeUi, uiFromCheckpoint } from './use-a-theme-ui';

export type ThemeOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};
// Scoped copies of Layout's size tokens; shared editor-look controls keep their defaults.
const PANEL_CLASSES = [
  'use-theme-panel -mx-3 [&_.demo-panel]:gap-2',
  '[&_.demo-tabs]:flex-nowrap [&_.demo-tabs]:gap-4',
  '[&_.demo-tabs>*]:text-xs [&_.demo-tabs>*]:leading-4 [&_.demo-tabs>*]:whitespace-nowrap',
  '[&_.demo-tabs>[aria-selected=true]]:border-accent',
  '[&_h3]:border-line [&_h3]:flex [&_h3]:items-center [&_h3]:gap-2 [&_h3]:border-t [&_h3]:pt-3 [&_h3]:text-xs [&_h3]:leading-4',
  '[&_section]:gap-2 [&_[role=tabpanel]]:gap-3',
  '[&_.demo-segments]:border-line-strong [&_.demo-segments]:bg-canvas [&_.demo-segments]:min-h-control [&_.demo-segments]:w-fit [&_.demo-segments]:gap-0 [&_.demo-segments]:overflow-hidden [&_.demo-segments]:rounded-xs [&_.demo-segments]:border',
  '[&_.demo-segment]:border-line-strong [&_.demo-segment]:text-ink-2 [&_.demo-segment]:m-0 [&_.demo-segment]:h-6.5 [&_.demo-segment]:border-b-0 [&_.demo-segment]:border-l [&_.demo-segment]:px-3 [&_.demo-segment]:text-xs [&_.demo-segment]:leading-4 [&_.demo-segment:first-child]:border-l-0',
  '[&_.demo-segment:has(input:checked)]:bg-ink [&_.demo-segment:has(input:checked)]:text-canvas',
  '[&_.demo-input>span:first-child]:min-w-0 [&_.demo-input>span:first-child]:truncate',
  '[&_.btn]:text-xs [&_.btn]:leading-4',
].join(' ');
const SIZES = { phone: 400, host: { narrow: 400, wide: 500 }, drawn: { narrow: 400, wide: 500 } };
const END: DemoCheckpoint = { calls: END_CALLS, ui: END_UI };
const context = () => demoContext('use-a-theme', () => 1000);
const end = () => playCalls(start(), END_CALLS, context());
export function useTheme({
  label = THEME_ID,
  autoplay = false,
  timing,
  script = THEME_SCRIPT,
}: ThemeOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const [ui, setUi] = useState<ThemeUi>(uiFromCheckpoint(END_UI));
  const project = useDemoProject({
    start,
    end,
    context,
    fieldCall: () => null,
    fieldValue: () => undefined,
  });
  const spec = useMemo(
    () => ({ ...specFor(project.project, { chromeLayout: 'subtract' }), animation: false }),
    [project.project],
  );
  const live = useLiveChart(host, spec, {
    label: 'use a theme',
    waitForEntrance: false,
  });
  const showEnd = () => {
    project.showEnd();
    setUi(uiFromCheckpoint(END_UI));
  };
  const restore = async (checkpoint: DemoCheckpoint) => {
    const next = uiFromCheckpoint(checkpoint.ui);
    await project.applyCheckpoint(checkpoint);
    flushSync(() => setUi(next));
  };
  const player = useDemo(
    rootRef,
    script,
    {
      reset: () => {
        project.reset();
        setUi(START_UI);
      },
      showEnd,
      applyCheckpoint: async (checkpoint) => {
        await restore(checkpoint);
        await live.settle();
      },
      settle: live.settle,
    },
    { id: THEME_ID, label, autoplay, timing },
  );
  const showResult = (index: number) => restore(chapterResult(THEME_SCRIPT, END, index));
  const showStart = (index: number) => restore(THEME_SCRIPT[index].checkpoint);
  const state = themeState(project.project);
  const deviceDark = useMediaQuery('(prefers-color-scheme: dark)', false);
  const dark = state.mode === 'force' || (state.mode === 'auto' && deviceDark);
  // The shared chart follows the page; keep this chart on its own output choice,
  // including after a page-theme change or a fresh mount.
  useEffect(() => {
    live.chart.current?.setDarkMode(dark ? 'force' : 'off');
  });
  const panel = (
    <div className={PANEL_CLASSES}>
      <ThemePanel
        ui={ui}
        state={state}
        undo={project.undoLabel}
        onUndo={project.undo}
        onTab={(tab) => setUi({ tab })}
        onTheme={(id) => {
          const theme = builtInThemes.find((theme) => theme.id === id);
          if (theme) project.apply({ name: 'theme.apply', input: { theme } });
        }}
        onMode={(mode) => project.apply({ name: 'theme.setDarkMode', input: { mode } })}
        onLocale={(locale) =>
          project.apply({
            name: 'theme.setLocale',
            input: { locale: locale === 'theme-default' ? null : locale },
          })
        }
      />
      {project.refusal ? <p role="alert">{project.refusal}</p> : null}
    </div>
  );
  const chartState = live.state;
  const drawn = chartState === 'drawn';
  const chart = (
    <div
      className="demo-stage"
      style={{
        ...chartHeightStyle(SIZES),
        // Host and drawn heights match, so the stacked chart has no overflow to make room for.
        ['--demo-stacked-overflow' as string]: '0px',
      }}
    >
      <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
        <div ref={host} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
      </div>
    </div>
  );
  return {
    sizes: SIZES,
    rootRef,
    player,
    panel,
    chart,
    chartFailed: chartState === 'failed',
    showResult,
    showStart,
    showEnd,
  };
}
