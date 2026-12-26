import type { SequenceSpec } from '@opendata-ai/openchart-core';
import { sequenceCapability } from '@opendata-ai/openchart-engine';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { SequenceSnapshot } from '@openstudio/mount';
import { useMemo, useRef, useState } from 'react';
import { useFolderSettings } from '../store/folder-settings';
import { Button, Dialog, Field, Segmented, Slider, Switch } from '../ui';
import { CHART_HOST_CLASSES } from './canvas/Preview';
import { OPERATION_CONTEXT } from './commands/run-operation';
import { useEditor } from './EditorProvider';
import { HistoryButtons } from './HistoryButtons';
import { SequenceDraft } from './SequenceDraft';
import { SequenceTimeline } from './SequenceTimeline';
import { Seconds, SequenceTiming } from './SequenceTiming';
import { SequenceViewEditor } from './SequenceViewEditor';
import { useSequencePreview } from './useSequencePreview';

type Intro = NonNullable<SequenceSpec['intro']>;
const opening: Intro = { style: 'draw', durationMs: 1200 };

/** Playback stays outside editor history. Replacing the project disposes the old clock. */
export default function SequenceSteps({ replay, close }: { replay: boolean; close: () => void }) {
  const { state, applyInDialog } = useEditor();
  const [moveFollowing, setMove] = useState(false);
  const [removing, setRemoving] = useState<SequenceSpec>();
  const [editing, setEditing] = useState<SequenceSpec>();
  const [draft, setDraft] = useState<{ sequence: SequenceSpec; frame?: SequenceSnapshot }>();
  const [refusal, setRefusal] = useState('');
  const project = state.history.present;
  const { spec, sequence } = project;
  const [intro, setIntro] = useState<Intro>(opening);
  const [selected, setSelected] = useState<string | null>(null);
  const [phone, setPhone] = useState(false);
  const selectedRef = useRef(selected);
  const [sample, setSample] = useState<SequenceSpec>();
  const original = useMemo<SequenceSpec>(
    () => sequence ?? { version: 1, intro, steps: [] },
    [sequence, intro],
  );
  const capability = useMemo(() => sequenceCapability(structuredClone(spec)), [spec]);
  const firstStep = capability.ok && !sequence && intro.style === 'none';
  const adding = draft?.sequence === original && capability.ok;
  const preview = adding && sample ? sample : original;
  const {
    run,
    target,
    status,
    error,
    problem: playbackIssue,
    motion,
    warnings,
    playChange,
    restore,
    description,
  } = useSequencePreview(project, preview, replay, selectedRef);
  const problem = capability.ok
    ? playbackIssue
    : `Sequence · ${capability.diagnostics[0].message} ${capability.diagnostics[0].suggestion}`;
  const step = preview.steps.find(
    (s) => s.id === (adding && sample ? sample.steps.at(-1)?.id : selected),
  );
  const openingView = {
    id: 'intro',
    name: 'Intro',
    atMs: 0,
    durationMs: preview.intro?.durationMs ?? 0,
    spec: preview.intro?.spec ?? {},
  };
  const folderWidth = useFolderSettings().settings.width;
  const destination = selected === 'intro' ? openingView : step;
  const revising = !!sequence && editing === sequence && !!destination && capability.ok;
  const openView = () => {
    run((p) => p.pause());
    setEditing(sequence);
  };
  const choose = (id: string | null) => {
    setMove(false);
    setRefusal('');
    selectedRef.current = id;
    setSelected(id);
    if (!id || id === 'intro' || preview.steps.some((s) => s.id === id))
      run((p) => (id ? p.goTo(id) : p.showBase()));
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
  const index = preview.steps.findIndex((s) => s.id === status?.stepId);
  const current = status?.stepId === null || !status ? -2 : index;
  return (
    <Dialog
      wide
      title="Sequence steps"
      isOpen
      onOpenChange={close}
      actions={
        sequence && removing === sequence && !adding && !revising ? (
          <>
            <p className="type-caption mr-auto max-h-28 overflow-auto" role="alert">
              {sequence.annotations?.length
                ? `Remove all steps and these temporary annotations? ${sequence.annotations.map((note) => (note.type === 'text' ? note.text : note.label || note.type)).join(', ')}.`
                : 'Remove all steps?'}{' '}
              The base chart stays unchanged.
            </p>
            <Button onPress={() => setRemoving(undefined)}>Keep sequence</Button>
            <Button
              variant="primary"
              onPress={() => {
                const result = applyInDialog({ name: 'sequence.remove', input: {} });
                if (result.ok) close();
                else {
                  setRemoving(undefined);
                  setRefusal(result.message);
                }
              }}
            >
              Confirm removal
            </Button>
          </>
        ) : (
          !adding &&
          !revising && (
            <>
              {sequence && (
                <Button
                  variant="ghost"
                  onPress={() => {
                    run((p) => p.pause());
                    setRemoving(sequence);
                  }}
                >
                  Remove sequence
                </Button>
              )}
              <Button onPress={close}>{sequence ? 'Done' : 'Cancel'}</Button>
              {firstStep ? (
                <Button variant="primary" onPress={() => setDraft({ sequence: preview })}>
                  Add first step
                </Button>
              ) : (
                !sequence && (
                  <Button
                    variant="primary"
                    isDisabled={Boolean(problem)}
                    onPress={() => save(preview)}
                  >
                    Create
                  </Button>
                )
              )}
            </>
          )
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
          {problem && !firstStep && <p role="alert">{problem}</p>}
          {warnings.map((text) => (
            <p key={text} className="type-caption">
              {text}
            </p>
          ))}
          <div className="min-w-0 border border-line bg-panel">
            <div
              ref={target}
              className={`${CHART_HOST_CLASSES} bg-canvas ${phone ? 'mx-auto w-80 max-w-full' : 'mx-auto w-full'}`}
              style={phone ? undefined : { maxWidth: folderWidth }}
            />
          </div>
          {description && <p className="type-caption">{description}</p>}
          {error && <p role="alert">{error}</p>}
          {!problem && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  isDisabled={current === -2 || adding || revising}
                  onPress={() =>
                    choose(current <= -1 ? null : (preview.steps[current - 1]?.id ?? 'intro'))
                  }
                >
                  Previous step
                </Button>
                <Button
                  isDisabled={current >= preview.steps.length - 1 || adding || revising}
                  onPress={() =>
                    choose(current === -2 ? 'intro' : (preview.steps[current + 1]?.id ?? null))
                  }
                >
                  Next step
                </Button>
                {motion && (
                  <>
                    <Button
                      variant={adding || revising ? 'secondary' : 'primary'}
                      onPress={() =>
                        run((p) =>
                          status?.playing ? p.pause() : status?.ended ? p.replay() : p.play(),
                        )
                      }
                    >
                      {status?.playing ? 'Pause' : status?.ended ? 'Replay' : 'Play'}
                    </Button>
                    <Button onPress={() => playChange(step)}>
                      {step ? 'Play change' : 'Play intro'}
                    </Button>
                    {status && !status.ended && status.timeMs > 0 && (
                      <Button variant="ghost" onPress={() => run((p) => p.replay())}>
                        Replay
                      </Button>
                    )}
                  </>
                )}
              </div>
              {motion ? (
                <Slider
                  label="Sequence time"
                  value={(status?.timeMs ?? 0) / 1000}
                  unit="s"
                  minValue={0}
                  maxValue={duration / 1000}
                  step={0.001}
                  onChange={(s) => run((p) => p.seek(Math.round(s * 1000)))}
                />
              ) : (
                <p className="type-caption">
                  Motion is off. Choose a step to see its settled view.
                </p>
              )}
              {sequence && sequence.steps.length > 0 && !adding && !revising && (
                <SequenceTimeline
                  sequence={sequence}
                  duration={duration}
                  selected={selected}
                  choose={choose}
                  time={status?.timeMs ?? 0}
                  moveFollowing={moveFollowing}
                  report={setRefusal}
                />
              )}
            </>
          )}
          <p className="type-caption text-muted">
            Images use the full base chart. Interactive embeds include the sequence.
          </p>
        </div>
        {revising ? (
          <SequenceViewEditor
            sequence={sequence}
            step={destination}
            series={capability.value.series}
            finish={() => setEditing(undefined)}
          />
        ) : adding ? (
          <div className="grid content-start gap-2">
            <p className="type-caption text-muted">
              Appending after {original.steps.at(-1)?.name ?? original.steps.at(-1)?.id ?? 'Intro'}
            </p>
            <SequenceDraft
              sequence={original}
              series={capability.value.series}
              preview={(call, id) => {
                const result = applyOperation(project, call, OPERATION_CONTEXT);
                if (!result.ok) return result.message;
                selectedRef.current = id;
                setSample(result.project.sequence);
                return '';
              }}
              finish={(id) => {
                setDraft(undefined);
                setSample(undefined);
                if (id) choose(id);
                else {
                  selectedRef.current = selected;
                  restore(original, draft.frame);
                }
              }}
            />
          </div>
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
              {[openingView, ...preview.steps].map((s) => (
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
                  run((p) => p.goTo(last?.id ?? 'intro'));
                  setDraft({ sequence, frame: status });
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
              <SequenceTiming
                key={step.id}
                step={step}
                sequence={preview}
                choose={choose}
                openView={capability.ok ? openView : undefined}
                moveFollowing={moveFollowing}
                setMove={setMove}
              />
            ) : (
              <>
                {sequence && selected === 'intro' && capability.ok && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="type-label-strong">Editing step · Intro</span>
                    <Button onPress={openView}>Edit view</Button>
                  </div>
                )}
                <Field label="Intro">
                  <Segmented
                    label="Intro"
                    value={preview.intro?.style ?? 'none'}
                    options={[
                      { value: 'draw', label: 'Draw' },
                      { value: 'fade', label: 'Fade' },
                      { value: 'none', label: 'None' },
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
