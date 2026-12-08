/** Small real-operation island exercising the kit without migrating the landing. */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { specFor } from '../../../lib/studio-demo';
import {
  bindField,
  DemoFrame,
  type DemoScript,
  type DemoTiming,
  DraftField,
  useDemo,
  useDemoProject,
  useHydrated,
  useLiveChart,
} from '../..';
import { chapterResult } from '../../react/WalkthroughIsland';
import { FAST_TIMING } from '../timing';
import { CALLS, ENTRY, SCRIPT } from './meta';
import { context, end, fieldCall, fieldValue, start } from './state';
import '../../../styles/global.css';

export const SIZES = { host: { narrow: 180, wide: 180 }, drawn: { narrow: 180, wide: 180 } };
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
  useLayoutEffect(() => {
    stage.current?.setAttribute('role', 'region');
    stage.current?.setAttribute('aria-label', 'Chart');
  }, []);
  const hydrated = useHydrated();
  const [active, setActive] = useState('Title');
  const showingResult = useRef(false);
  const project = useDemoProject({ start, end, context, fieldCall, fieldValue });
  const spec = useMemo(
    () => ({ ...specFor(project.project, { chromeLayout: 'subtract' }), animation: false }),
    [project.project],
  );
  const live = useLiveChart(host, spec, {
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
        showingResult.current = false;
      },
      showEnd: () => {
        project.showEnd();
        setActive('Title');
        showingResult.current = false;
      },
      type: (data) => {
        setActive(data.element.dataset.field === 'subtitle' ? 'Subtitle' : 'Title');
        typing(data);
      },
      applyCheckpoint: async (checkpoint) => {
        await project.applyCheckpoint(checkpoint);
        flushSync(() => {
          setActive(checkpoint.ui?.panel ?? 'Title');
          showingResult.current = false;
        });
        await live.settle();
      },
      settle: live.settle,
    },
    { id: ENTRY.id, label, autoplay, timing },
  );
  const seek = async (index: number) => {
    await player.seek(index);
    const checkpoint = chapterResult(SCRIPT, { calls: CALLS, ui: { panel: 'Title' } }, index);
    await project.applyCheckpoint(checkpoint);
    flushSync(() => setActive(checkpoint.ui?.panel ?? 'Title'));
    await live.settle();
    showingResult.current = true;
  };
  const control = {
    ...player,
    play: () => {
      if (!showingResult.current) return player.play();
      void player.seek(player.chapterIndex).then((landed) => {
        if (landed) {
          showingResult.current = false;
          player.play();
        }
      });
    },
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
          showingResult.current = false;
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
        chartState={live.state}
        drawnHeight={180}
        targets={[]}
        panelLabel={`${label} fields`}
        fields={fields}
        undoLabel={project.undoLabel}
        onUndo={project.undo}
        player={control}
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
      />
    </section>
  );
}
