/** Small real-operation island exercising the kit without migrating the landing. */
import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { specFor, staticSvg } from '../../../lib/studio-demo';
import {
  bindField,
  DemoFrame,
  type DemoScript,
  DemoStill,
  type DemoTiming,
  DraftField,
  useDemo,
  useDemoProject,
  useHydrated,
  useLiveChart,
  useMediaQuery,
} from '../..';
import { playCalls } from '../../state/demo-history';
import { FAST_TIMING } from '../timing';
import { ENTRY, SCRIPT } from './meta';
import { context, end, fieldCall, fieldValue, start } from './state';
import '../../../styles/global.css';

export const SIZES = { host: { narrow: 180, wide: 180 }, drawn: { narrow: 180, wide: 180 } };
function still(project: ReturnType<typeof start>, id: number) {
  return (
    <div key={id}>
      <output aria-label="Still text">
        {JSON.stringify({
          title: fieldValue(project, 'title'),
          subtitle: fieldValue(project, 'subtitle'),
        })}
      </output>
      <div
        dangerouslySetInnerHTML={{
          __html: staticSvg(project, {
            width: 335,
            height: 180,
            chromeLayout: 'subtract',
            idPrefix: `fixture-${id}`,
          }),
        }}
      />
    </div>
  );
}
const STILLS = Object.fromEntries([
  ...SCRIPT.map((chapter, i) => [
    i,
    still(playCalls(start(), chapter.checkpoint.calls, context()).project, i),
  ]),
  [SCRIPT.length, still(end().project, SCRIPT.length)],
]);

export function FixtureDemo({
  label = 'Fixture',
  autoplay = ENTRY.kind === 'landing',
  timing = FAST_TIMING,
  script = SCRIPT,
}: {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
}) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)', false);
  const [active, setActive] = useState('Title');
  const [positioned, setPositioned] = useState(false);
  const project = useDemoProject({ start, end, context, fieldCall, fieldValue });
  const spec = useMemo(
    () => ({ ...specFor(project.project, { chromeLayout: 'subtract' }), animation: false }),
    [project.project],
  );
  const live = useLiveChart(host, motion ? spec : null, {
    label: 'fixture',
    waitForEntrance: false,
  });
  const typing = bindField(project, (element) => element.dataset.field ?? null);
  const player = useDemo(
    root,
    script,
    {
      reset: () => {
        project.reset();
        setActive('Title');
        setPositioned(true);
      },
      showEnd: () => {
        project.showEnd();
        setActive('Title');
        setPositioned(false);
      },
      type: (data) => {
        setActive(data.element.dataset.field === 'subtitle' ? 'Subtitle' : 'Title');
        typing(data);
      },
      applyCheckpoint: async (checkpoint) => {
        await project.applyCheckpoint(checkpoint);
        flushSync(() => {
          setActive(checkpoint.ui?.panel ?? 'Title');
          setPositioned(true);
        });
        await live.settle();
      },
      settle: live.settle,
    },
    { id: ENTRY.id, label, autoplay, timing },
  );
  const seek = async (index: number) => {
    if (!motion) {
      const checkpoint = SCRIPT[index].checkpoint;
      await project.applyCheckpoint(checkpoint);
      flushSync(() => {
        setActive(checkpoint.ui?.panel ?? 'Title');
        setPositioned(true);
      });
    }
    await player.seek(index);
  };
  const fields = (
    <>
      <output aria-label="Project text">
        {JSON.stringify({
          title: fieldValue(project.project, 'title'),
          subtitle: fieldValue(project.project, 'subtitle'),
        })}
      </output>
      <output aria-label="Panel">{active}</output>
      {['title', 'subtitle'].map((key) => (
        <DraftField
          key={key}
          field={key}
          label={key === 'title' ? 'Title' : 'Subtitle'}
          value={fieldValue(project.project, key) ?? ''}
          draft={project.draftValue?.key === key ? project.draftValue.text : null}
          disabled={false}
          onDraft={(text) => project.draft(key, text)}
          onCommit={() => project.commit(key)}
        />
      ))}
      <label>
        Unmapped
        <input aria-label="Unmapped" value="Untouched" readOnly />
      </label>
      <button
        type="button"
        onClick={() => {
          project.reset();
          setActive('Title');
          setPositioned(true);
        }}
      >
        Reset project
      </button>
      <button
        type="button"
        onClick={() =>
          project.apply({ name: 'text.set', input: { key: 'title', text: 'Reader title' } })
        }
      >
        Use reader title
      </button>
      {project.refusal ? <p role="alert">{project.refusal}</p> : null}
    </>
  );
  return (
    <section aria-label={label}>
      <DemoFrame
        rootRef={root}
        stageRef={stage}
        hostRef={host}
        sizes={SIZES}
        hydrated={hydrated}
        chartState={motion ? live.state : 'waiting'}
        drawnHeight={180}
        targets={[]}
        panelLabel={`${label} fields`}
        fields={fields}
        undoLabel={project.undoLabel}
        onUndo={project.undo}
        player={player}
        chapters={player.chapters}
        chapterIndex={player.chapterIndex}
        onSeek={seek}
        footer={({ chapters, chapterIndex, onSeek }) => (
          <nav aria-label={`${label} chapters`}>
            <button
              type="button"
              disabled={chapterIndex === 0}
              onClick={() => onSeek?.(chapterIndex - 1)}
            >
              Back
            </button>
            <button
              type="button"
              disabled={chapterIndex === chapters.length - 1}
              onClick={() => onSeek?.(chapterIndex + 1)}
            >
              Next
            </button>
            {chapters.map(({ caption }, i) => (
              <button
                type="button"
                key={caption}
                aria-current={chapterIndex === i ? 'step' : undefined}
                onClick={() => onSeek?.(i)}
              >
                {caption}
              </button>
            ))}
          </nav>
        )}
      >
        <DemoStill
          stills={STILLS}
          chapterIndex={positioned ? player.chapterIndex : SCRIPT.length}
        />
      </DemoFrame>
    </section>
  );
}
