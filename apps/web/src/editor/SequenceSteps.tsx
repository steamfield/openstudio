import type { SequenceSpec, SequenceStep } from '@opendata-ai/openchart-core';
import { sequenceCapability } from '@opendata-ai/openchart-engine';
import { playbackProblem, sequenceProblem } from '@openstudio/core/sequence';
import { darkModeOf } from '@openstudio/core/theme/dark-mode';
import {
  type ChartSequenceController,
  mountVisualization,
  type SequenceSnapshot,
} from '@openstudio/mount';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dialog, Field, NumberField, Segmented, Slider, Switch } from '../ui';
import { CHART_HOST_CLASSES } from './canvas/Preview';
import { useEditor } from './EditorProvider';
import { HistoryButtons } from './HistoryButtons';
import { SequenceDraft } from './SequenceDraft';
import { SequenceViewEditor } from './SequenceViewEditor';

type Intro = NonNullable<SequenceSpec['intro']>;
const opening: Intro = { style: 'draw', durationMs: 1200 };

function Seconds({
  label,
  value,
  change,
}: {
  label: string;
  value: number;
  change: (ms: number) => void;
}) {
  return (
    <Field label={label}>
      <NumberField
        label={`${label} in seconds`}
        unit="s"
        value={value / 1000}
        step={0.001}
        minValue={0}
        isRequired
        onChange={(n) => {
          if (n !== null) change(Math.round(n * 1000));
        }}
      />
    </Field>
  );
}

function Timing({ step }: { step: SequenceStep }) {
  const { applyInDialog } = useEditor();
  const [moveFollowing, setMove] = useState(false);
  const [problem, setProblem] = useState('');
  const edit = (change: Partial<Pick<SequenceStep, 'atMs' | 'durationMs' | 'ease'>>) => {
    const result = applyInDialog({
      name: 'sequence.edit',
      input: { stepId: step.id, moveFollowing, ...change },
    });
    setProblem(result.ok ? '' : result.message);
  };
  return (
    <>
      <p className="type-label-strong">Editing step · {step.name ?? step.id}</p>
      <Seconds label="Start" value={step.atMs} change={(atMs) => edit({ atMs })} />
      <Seconds
        label="Duration"
        value={step.durationMs}
        change={(durationMs) => edit({ durationMs })}
      />
      <Field label="Easing">
        <Segmented
          label="Easing"
          value={step.ease ?? 'smooth'}
          options={[
            { label: 'Smooth', value: 'smooth' },
            { label: 'Gentle', value: 'gentle' },
          ]}
          onChange={(ease) => edit({ ease })}
        />
      </Field>
      <Switch label="Move following steps too" value={moveFollowing} onChange={setMove} />
      {problem && (
        <p role="alert" className="type-caption text-danger">
          {problem}
        </p>
      )}
    </>
  );
}

/** Playback stays outside editor history. Replacing the project disposes the old clock. */
export default function SequenceSteps({ replay, close }: { replay: boolean; close: () => void }) {
  const { state, apply, applyInDialog } = useEditor();
  const [editing, setEditing] = useState<SequenceSpec>();
  const [draft, setDraft] = useState<SequenceSpec>();
  const [refusal, setRefusal] = useState('');
  const project = state.history.present;
  const { spec, sequence } = project;
  const [intro, setIntro] = useState<Intro>(opening);
  const [selected, setSelected] = useState<string | null>(null);
  const [phone, setPhone] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<SequenceSnapshot>();
  const target = useRef<HTMLDivElement>(null);
  const controller = useRef<ChartSequenceController | null>(null);
  const startPlaying = useRef(replay);
  const selectedRef = useRef(selected);
  const preview = useMemo<SequenceSpec>(
    () => sequence ?? { version: 1, intro, steps: [] },
    [sequence, intro],
  );
  const capability = useMemo(() => sequenceCapability(structuredClone(spec)), [spec]);
  const adding = draft !== undefined && draft === sequence && capability.ok;
  const problem = useMemo(() => {
    return capability.ok
      ? playbackProblem(spec, preview)
      : sequenceProblem(capability.diagnostics[0]);
  }, [spec, preview, capability]);
  useEffect(() => {
    const host = target.current;
    if (!host || problem) return;
    let active = true;
    let unsubscribe = () => {};
    setError('');
    const mounted = mountVisualization(host, spec, {
      darkMode: darkModeOf(project),
      interaction: 'read',
      reader: false,
      sequence: { ...preview, start: 'manual' },
      onError: (message) => {
        if (active && message) setError(message);
      },
    });
    void mounted.whenDrawn().then(
      () => {
        const player = mounted.sequence;
        if (!active || !player) return;
        controller.current = player;
        unsubscribe = player.subscribe(setStatus);
        if (startPlaying.current) {
          startPlaying.current = false;
          player.replay();
        } else if (
          selectedRef.current &&
          (selectedRef.current === 'intro' ||
            preview.steps.some((s) => s.id === selectedRef.current))
        )
          player.goTo(selectedRef.current);
      },
      (cause) => {
        if (active) setError(cause.message);
      },
    );
    return () => {
      active = false;
      unsubscribe();
      controller.current = null;
      mounted.destroy();
    };
  }, [project, spec, preview, problem]);
  const step = preview.steps.find((s) => s.id === selected);
  const revising = !!sequence && editing === sequence && !!step && capability.ok;
  const choose = (id: string | null) => {
    selectedRef.current = id;
    setSelected(id);
    if (id) controller.current?.goTo(id);
    else controller.current?.showBase();
  };
  const save = (next: SequenceSpec) => {
    const result = applyInDialog({
      name: 'sequence.set',
      input: { sequence: next, replace: Boolean(sequence) },
    });
    setRefusal(result.ok ? '' : result.message);
  };
  const last = preview.steps.at(-1);
  const duration = last ? last.atMs + last.durationMs : (preview.intro?.durationMs ?? 0);
  const motion =
    spec.animation !== false && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <Dialog
      wide
      title="Sequence steps"
      isOpen
      onOpenChange={close}
      actions={
        !adding &&
        !revising && (
          <>
            {sequence && (
              <Button
                variant="ghost"
                onPress={() => {
                  if (apply({ name: 'sequence.remove', input: {} })) close();
                }}
              >
                Remove sequence
              </Button>
            )}
            <Button onPress={close}>{sequence ? 'Done' : 'Cancel'}</Button>
            {!sequence && (
              <Button variant="primary" isDisabled={Boolean(problem)} onPress={() => save(preview)}>
                Create
              </Button>
            )}
          </>
        )
      }
    >
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 content-start gap-3">
          <div className="flex items-center justify-between">
            <Segmented
              label="Chart width"
              value={phone ? 'phone' : 'chart'}
              options={[
                { label: 'Chart', value: 'chart' },
                { label: 'Phone', value: 'phone' },
              ]}
              onChange={(v) => setPhone(v === 'phone')}
            />
            <span className="type-data">{duration / 1000} s</span>
          </div>
          {problem ? (
            <p role="alert">{problem}</p>
          ) : (
            <div className="min-w-0 border border-line bg-panel">
              <div
                ref={target}
                className={`${CHART_HOST_CLASSES} bg-canvas ${phone ? 'mx-auto w-80 max-w-full' : 'w-full'}`}
              />
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          {!problem && motion && (
            <div className="flex items-center gap-2">
              <Button
                variant={adding ? 'secondary' : 'primary'}
                onPress={() =>
                  status?.playing
                    ? controller.current?.pause()
                    : status?.ended
                      ? controller.current?.replay()
                      : controller.current?.play()
                }
              >
                {status?.playing ? 'Pause' : status?.ended ? 'Replay' : 'Play'}
              </Button>
              <Slider
                label="Sequence time"
                value={(status?.timeMs ?? 0) / 1000}
                unit="s"
                minValue={0}
                maxValue={duration / 1000}
                step={0.001}
                onChange={(s) => controller.current?.seek(Math.round(s * 1000))}
              />
            </div>
          )}
          {!motion && (
            <p className="type-caption">Motion is off. Choose a step to see its settled view.</p>
          )}
          <p className="type-caption text-muted">
            Images use the full base chart. Interactive embeds include the sequence.
          </p>
        </div>
        {revising ? (
          <SequenceViewEditor
            sequence={sequence}
            step={step}
            series={capability.value.series}
            finish={() => setEditing(undefined)}
          />
        ) : adding ? (
          <SequenceDraft
            sequence={draft}
            series={capability.value.series}
            finish={(id) => {
              setDraft(undefined);
              if (id) {
                selectedRef.current = id;
                setSelected(id);
              }
            }}
          />
        ) : (
          <div className="grid content-start gap-2">
            <div className="flex items-center justify-between">
              <Button variant="ghost" onPress={() => choose(null)}>
                Base chart
              </Button>
              <div className="flex">
                <HistoryButtons />
              </div>
            </div>
            <div className="grid max-h-60 overflow-auto divide-y divide-line border-y border-line">
              {[
                { id: 'intro', name: 'Intro', atMs: 0, durationMs: preview.intro?.durationMs ?? 0 },
                ...preview.steps,
              ].map((s) => (
                <div
                  key={s.id}
                  className={
                    'flex items-center justify-between gap-2 py-1 pr-2 ' +
                    (status?.stepId === s.id ? 'bg-accent-wash' : '')
                  }
                >
                  <Button
                    variant="ghost"
                    wrap
                    isSelected={s.id === selected}
                    onPress={() => choose(s.id)}
                  >
                    {s.name ?? s.id}
                  </Button>
                  <span className="type-data shrink-0">
                    {s.atMs / 1000}–{(s.atMs + s.durationMs) / 1000} s
                  </span>
                </div>
              ))}
            </div>
            {sequence && !problem && (
              <Button
                onPress={() => {
                  controller.current?.pause();
                  setDraft(sequence);
                }}
              >
                Add step
              </Button>
            )}
            {refusal && (
              <p role="alert" className="type-caption text-danger">
                {refusal}
              </p>
            )}
            {step ? (
              <>
                <Timing key={step.id} step={step} />
                {capability.ok && <Button onPress={() => setEditing(sequence)}>Edit view</Button>}
              </>
            ) : (
              <>
                <Field label="Intro">
                  <Segmented
                    label="Intro"
                    value={preview.intro?.style ?? 'none'}
                    options={[
                      { value: 'draw', label: 'Draw' },
                      { value: 'fade', label: 'Fade' },
                      ...(sequence ? [{ value: 'none' as const, label: 'None' }] : []),
                    ]}
                    onChange={(style) => {
                      const next = {
                        ...preview.intro,
                        style,
                        durationMs: style === 'none' ? 0 : preview.intro?.durationMs || 1200,
                      };
                      if (sequence) save({ ...sequence, intro: next });
                      else setIntro(next);
                    }}
                  />
                </Field>
                {preview.intro && preview.intro.style !== 'none' && (
                  <Seconds
                    label="Duration"
                    value={preview.intro.durationMs}
                    change={(durationMs) => {
                      const next = { ...(preview.intro ?? opening), durationMs };
                      if (sequence) save({ ...sequence, intro: next });
                      else setIntro(next);
                    }}
                  />
                )}
              </>
            )}
            {sequence && (
              <Switch
                label="Play when visible"
                value={sequence.start === 'visible'}
                onChange={(value) => save({ ...sequence, start: value ? 'visible' : 'manual' })}
              />
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
