/** The editor owns selection. OpenChart owns every frame and the playback clock. */
import type { SequenceResult, SequenceSpec, SequenceStep } from '@opendata-ai/openchart-core';
import { prepareSequence } from '@opendata-ai/openchart-engine';
import type { StudioProject } from '@openstudio/core/project';
import { reportSizes } from '@openstudio/core/render-report/sizes';
import { sequenceDescriptions } from '@openstudio/core/sequence-description';
import { darkModeOf } from '@openstudio/core/theme/dark-mode';
import {
  type ChartSequenceController,
  mountVisualization,
  type SequenceSnapshot,
} from '@openstudio/mount';
import { useEffect, useMemo, useRef, useState } from 'react';
import { startingChartWidth } from '../store/folder-settings';

function inspect(project: StudioProject, preview: SequenceSpec, width: number) {
  const sizes = reportSizes(project, startingChartWidth());
  const warnings = new Set<string>();
  let motion = false;
  let descriptions = new Map<string, string>();
  for (const size of [...sizes, { ...sizes[0], id: 'Preview', width }]) {
    const plan = prepareSequence(structuredClone(project.spec), structuredClone(preview), size);
    const title = (id?: string) =>
      preview.steps.find((s) => s.id === id)?.name ?? (id === 'intro' ? 'Intro' : 'Sequence');
    if (!plan.ok) {
      const issue = plan.diagnostics[0];
      const problem = issue.path.includes('point')
        ? `${title(issue.stepId)} needs a matching point. Open Edit view to relink the note or remove it.`
        : `${title(issue.stepId)} · ${issue.message} ${issue.suggestion}`;
      return { problem, motion: false, warnings: [], descriptions };
    }
    motion = plan.value.motion;
    if (size.id === 'Preview') descriptions = sequenceDescriptions(plan.value);
    else
      for (const issue of plan.warnings)
        warnings.add(
          `${size.id === 'phone' ? 'Phone' : 'Chart'} · ${title(issue.stepId)} · ${issue.message}`,
        );
  }
  return { motion, descriptions, warnings: [...warnings], problem: undefined };
}

/** At a shared boundary, seeking can show the next cut instead of the pinned step. */
function showFrame(
  player: ChartSequenceController,
  sequence: SequenceSpec,
  frame: SequenceSnapshot,
) {
  const { stepId, timeMs } = frame;
  if (stepId === null) return player.showBase();
  const step = sequence.steps.find((s) => s.id === stepId);
  const end = step ? step.atMs + step.durationMs : (sequence.intro?.durationMs ?? 0);
  return timeMs === end ? player.goTo(stepId) : player.seek(timeMs);
}

/** Remount on a document change. Width and reduced-motion changes keep the same player. */
export function useSequencePreview(
  project: StudioProject,
  preview: SequenceSpec,
  replay: boolean,
  selected: React.RefObject<string | null>,
) {
  const [width, setWidth] = useState(startingChartWidth);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<SequenceSnapshot>();
  const target = useRef<HTMLDivElement>(null);
  const controller = useRef<ChartSequenceController | null>(null);
  const startPlaying = useRef(replay);
  const pending = useRef<{ sequence: SequenceSpec; frame: SequenceSnapshot } | null>(null);
  const stop = useRef<{ id: string; end: number } | null>(null);
  const media = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), []);
  const [reduced, setReduced] = useState(media.matches);
  useEffect(() => {
    const update = () => setReduced(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [media]);
  const { problem, motion, warnings, descriptions } = useMemo(
    () => inspect(project, preview, width),
    [project, preview, width],
  );
  const run = (command: (p: ChartSequenceController) => SequenceResult<void>) => {
    stop.current = null;
    const player = controller.current;
    if (!player) return;
    const result = command(player);
    setError(result.ok ? '' : result.diagnostics[0].message);
  };
  // A preview replaces the player. Wait for the original to remount before restoring its frame.
  const restore = (sequence: SequenceSpec, frame?: SequenceSnapshot) => {
    if (!frame) return;
    if (sequence === preview) run((p) => showFrame(p, sequence, frame));
    else pending.current = { sequence, frame };
  };
  useEffect(() => {
    const host = target.current;
    if (!host) return;
    let active = true;
    let unsubscribe = () => {};
    setError('');
    setStatus(undefined);
    const mount = mountVisualization(host, project.spec, {
      darkMode: darkModeOf(project),
      interaction: 'read',
      reader: false,
      sequence: problem ? undefined : { ...preview, start: 'manual' },
      onDrawn: ({ width }) => {
        if (active && width > 0) setWidth(Math.round(width));
      },
      onError: (message) => {
        if (active && message) setError(message);
      },
    });
    void mount.whenDrawn().then(
      () => {
        const player = mount.sequence;
        if (!active || !player) return;
        controller.current = player;
        unsubscribe = player.subscribe((state) => {
          const until = stop.current;
          if (until && state.timeMs >= until.end) {
            stop.current = null;
            const settled = player.goTo(until.id);
            if (!settled.ok) setError(settled.diagnostics[0].message);
            return;
          }
          setStatus(state);
        });
        const id = selected.current;
        const restoreFrame = pending.current;
        pending.current = null;
        if (restoreFrame?.sequence === preview) {
          const result = showFrame(player, preview, restoreFrame.frame);
          if (!result.ok) setError(result.diagnostics[0].message);
        } else if (startPlaying.current) {
          startPlaying.current = false;
          if (!media.matches) {
            const start = player.replay();
            if (!start.ok && start.diagnostics[0].code !== 'motion-disabled')
              setError(start.diagnostics[0].message);
          }
        } else if (id && (id === 'intro' || preview.steps.some((step) => step.id === id))) {
          const result = player.goTo(id);
          if (!result.ok) setError(result.diagnostics[0].message);
        }
      },
      (cause) => {
        if (active) setError(cause.message);
      },
    );
    return () => {
      active = false;
      stop.current = null;
      unsubscribe();
      controller.current = null;
      mount.destroy();
    };
  }, [project, preview, problem, media, selected]);
  function playChange(step?: SequenceStep) {
    const at = step?.atMs ?? 0;
    const end = at + (step?.durationMs ?? preview.intro?.durationMs ?? 0);
    run((p) => {
      if (end === at) return p.goTo(step?.id ?? 'intro');
      const start = p.seek(Math.max(0, at - 200));
      if (!start.ok) return start;
      stop.current = { id: step?.id ?? 'intro', end };
      return p.play();
    });
  }
  return {
    run,
    target,
    status,
    error,
    problem,
    description: status?.stepId ? descriptions.get(status.stepId) : undefined,
    motion: !reduced && motion,
    warnings,
    playChange,
    restore,
  };
}
