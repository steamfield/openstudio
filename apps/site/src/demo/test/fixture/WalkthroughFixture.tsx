/**
 * The walkthrough fixture's island, built the way a docs walkthrough module
 * is: a hook that returns the `WalkthroughIsland` parts (real core operations,
 * real live chart), and a component that renders them inside the wrapper
 * `Walkthrough.astro` writes, with the chapter stills drawn by OpenChart.
 */
import { useMemo, useRef } from 'react';
import {
  type OperationCall,
  type StudioProject,
  type SupportedSpec,
  specFor,
  staticSvg,
} from '../../../lib/studio-demo';
import {
  bindField,
  type DemoCheckpoint,
  type DemoTiming,
  DraftField,
  UndoButton,
  useDemo,
  useLiveChart,
} from '../..';
import {
  type ChapterStill,
  chapterResult,
  InertControl,
  STILLS_ATTRIBUTE,
  WalkthroughIsland,
  type WalkthroughIslandProps,
} from '../../react/WalkthroughIsland';
import { useDemoProject } from '../../state/use-demo-project';
import { FAST_TIMING } from '../timing';
import {
  chapterEnd,
  chapterHistory,
  WALKTHROUGH_CALLS,
  WALKTHROUGH_CAPTIONS,
  WALKTHROUGH_ID,
  WALKTHROUGH_SCRIPT,
  WALKTHROUGH_TITLE,
  walkthroughContext,
  walkthroughStart,
} from './walkthrough-fixture';
import '../../../styles/global.css';

const FIELDS = [
  { key: 'title', label: 'Title' },
  { key: 'subtitle', label: 'Subtitle' },
] as const;

function fieldValue(project: StudioProject, key: string): string | undefined {
  if (key !== 'title' && key !== 'subtitle') return undefined;
  const value = project.spec.chrome?.[key];
  return typeof value === 'string' ? value : (value?.text ?? '');
}

const fieldCall = (_project: StudioProject, key: string, text: string): OperationCall | null =>
  key === 'title' || key === 'subtitle' ? { name: 'text.set', input: { key, text } } : null;

const svgSource = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

/** The stills the build would list, drawn in the browser as data URLs; alt names the step and title. */
export function fixtureStills(): ChapterStill[] {
  return WALKTHROUGH_CAPTIONS.map((_, chapter) => {
    const project = chapterEnd(chapter);
    const draw = (width: number) =>
      svgSource(staticSvg(project, { width, idPrefix: `walkthrough-${chapter}-${width}` }));
    return {
      chapter,
      alt: `Still ${chapter + 1}: ${fieldValue(project, 'title')}`,
      narrow: draw(335),
      wide: draw(880),
    };
  });
}

export type FixtureOptions = {
  timing?: Partial<DemoTiming>;
  label?: string;
  /** Hands the live chart a spec OpenChart refuses, so the draw fails. */
  brokenChart?: boolean;
  /**
   * Runs after the player's seek has put the island in a checkpoint and the chart
   * has redrawn, and holds the seek until it resolves; a rejection fails the seek.
   */
  afterSeek?: (checkpoint: DemoCheckpoint) => Promise<void>;
  /** Adds a tall note to the panel while nothing has been edited, so chapter 1's start is its tallest state. */
  startNote?: boolean;
  /** Makes `showResult` throw for this chapter, as a failed redraw would. */
  failResult?: number;
};

/** The fixture's walkthrough parts, as a walkthrough module's hook returns them. */
export function useWalkthroughFixture({
  timing = FAST_TIMING,
  label = WALKTHROUGH_ID,
  brokenChart = false,
  afterSeek,
  failResult,
  startNote = false,
}: FixtureOptions = {}): Omit<WalkthroughIslandProps, 'demoId' | 'title'> {
  const rootRef = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const project = useDemoProject({
    start: walkthroughStart,
    end: () => chapterHistory(WALKTHROUGH_CAPTIONS.length - 1),
    context: walkthroughContext,
    fieldCall,
    fieldValue,
  });
  const spec = useMemo(() => {
    const drawn = { ...specFor(project.project), animation: false } as SupportedSpec;
    return brokenChart ? ({ ...drawn, mark: 'no-such-mark' } as unknown as SupportedSpec) : drawn;
  }, [project.project, brokenChart]);
  // Drawn without animation, so reduced motion gets the same chart, and a reader's change shows on it.
  const live = useLiveChart(host, spec, { label, waitForEntrance: false });
  const player = useDemo(
    rootRef,
    WALKTHROUGH_SCRIPT,
    {
      reset: project.reset,
      showEnd: project.showEnd,
      type: bindField(project, (element) => element.dataset.field ?? null),
      applyCheckpoint: async (checkpoint) => {
        await project.applyCheckpoint(checkpoint);
        await live.settle();
        await afterSeek?.(checkpoint);
      },
      settle: live.settle,
    },
    { id: WALKTHROUGH_ID, label, autoplay: false, timing },
  );
  const showResult = async (index: number) => {
    if (index === failResult) throw new Error(`The fixture cannot show chapter ${index + 1}.`);
    await project.applyCheckpoint(
      chapterResult(WALKTHROUGH_SCRIPT, { calls: WALKTHROUGH_CALLS }, index),
    );
  };
  const showStart = (index: number) =>
    project.applyCheckpoint(WALKTHROUGH_SCRIPT[index].checkpoint);
  const panel = (
    <section aria-label="Text">
      {FIELDS.map(({ key, label: fieldLabel }) => (
        <DraftField
          key={key}
          field={key}
          label={fieldLabel}
          value={fieldValue(project.project, key) ?? ''}
          draft={project.draftValue?.key === key ? project.draftValue.text : null}
          disabled={false}
          onDraft={(text) => project.draft(key, text)}
          onCommit={() => project.commit(key)}
        />
      ))}
      <InertControl>
        {(inert) => (
          // A real action, which InertControl must keep from running.
          <button
            type="button"
            className="btn btn-sm"
            {...inert}
            onClick={() =>
              project.apply({ name: 'text.set', input: { key: 'title', text: 'Themed' } })
            }
          >
            Theme
          </button>
        )}
      </InertControl>
      {startNote && project.undoLabel === null ? <div style={{ height: 700 }} /> : null}
      <UndoButton
        label={project.undoLabel}
        disabled={project.undoLabel === null}
        onUndo={project.undo}
      />
    </section>
  );
  return {
    rootRef,
    player,
    showResult,
    showStart,
    showEnd: project.showEnd,
    panel,
    chart: <div ref={host} className="walkthrough-fixture-chart" />,
    chartFailed: live.state === 'failed',
  };
}

/** The fixture walkthrough inside the wrapper Walkthrough.astro renders. */
export function WalkthroughFixture({
  stills,
  ...options
}: FixtureOptions & { stills: readonly ChapterStill[] }) {
  return (
    <div {...{ [STILLS_ATTRIBUTE]: JSON.stringify(stills) }}>
      <WalkthroughIsland
        demoId={WALKTHROUGH_ID}
        title={WALKTHROUGH_TITLE}
        {...useWalkthroughFixture(options)}
      />
    </div>
  );
}
