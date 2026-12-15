import type { EmbedDocument } from '@openstudio/core/embed-document';
import { describeSequence } from '@openstudio/core/sequence-description';
import type { ChartSequenceController, SequenceSnapshot } from '@openstudio/mount';

/** The player owns time. The controls only display snapshots and request navigation. */
export function addControls(
  container: HTMLElement,
  chart: EmbedDocument,
  player: ChartSequenceController,
) {
  const root = container.ownerDocument;
  const controls = root.createElement('div');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Chart playback');
  controls.style.cssText =
    'display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px;font:13px/1.4 Inter,sans-serif;color-scheme:light dark;color:CanvasText;background:Canvas';
  const steps = [
    { id: 'intro', name: 'Intro', atMs: 0, durationMs: chart.sequence?.intro?.durationMs ?? 0 },
    ...(chart.sequence?.steps ?? []),
  ];
  let between = false;
  let index = -1;
  let playing = false;
  let position = 0;
  const failure = root.createElement('span');
  failure.setAttribute('role', 'alert');
  const check = (result: ReturnType<ChartSequenceController['play']>) => {
    failure.textContent = result.ok ? '' : result.diagnostics[0].message;
  };
  const button = (label: string, run: () => ReturnType<ChartSequenceController['play']>) => {
    const b = root.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'font:inherit;padding:4px 8px;cursor:pointer';
    b.onclick = () => check(run());
    controls.append(b);
    return b;
  };
  const play = button('Play', () => (playing ? player.pause() : player.play()));
  const replay = button('Replay', () => player.replay());
  const previous = button('Previous step', () =>
    index > 0 ? player.goTo(steps[index - 1].id) : player.showBase(),
  );
  const next = button('Next step', () => player.goTo(steps[between ? index : index + 1].id));
  button('Show full chart', () => player.showBase());
  const slider = root.createElement('input');
  slider.type = 'range';
  slider.min = '0';
  slider.step = '1';
  slider.style.cssText = 'flex:1 1 160px;min-width:0';
  slider.setAttribute('aria-label', 'Sequence time');
  slider.oninput = () => check(player.seek(slider.valueAsNumber));
  const time = root.createElement('span');
  const status = root.createElement('span');
  status.setAttribute('role', 'status');
  status.style.flexBasis = '100%';
  const description = root.createElement('span');
  description.id = 'openstudio-step-description';
  status.setAttribute('aria-describedby', description.id);
  description.style.cssText = 'flex-basis:100%;overflow-wrap:anywhere';
  controls.append(slider, time, status, description, failure);
  container.append(controls);
  const reduced = root.defaultView?.matchMedia('(prefers-reduced-motion: reduce)');
  let width = 0;
  let info: ReturnType<typeof describeSequence>;
  const describe = () => {
    const step = steps[index];
    const text = step ? (info.descriptions.get(step.id) ?? '') : '';
    if (description.textContent !== text) description.textContent = text;
  };
  const navigation = () => {
    const step = steps[index];
    between =
      !!step &&
      !playing &&
      !slider.hidden &&
      position >= step.atMs &&
      position < step.atMs + step.durationMs;
    previous.textContent = between ? 'Inspect before' : 'Previous step';
    next.textContent = between ? 'Inspect after' : 'Next step';
    previous.disabled = index < 0;
    next.disabled = !between && index === steps.length - 1;
  };
  const motion = () => {
    const nextWidth = Math.round(container.getBoundingClientRect().width) || chart.width;
    if (nextWidth !== width) {
      info = describeSequence(chart, nextWidth);
      width = nextWidth;
      describe();
    }

    play.hidden = replay.hidden = slider.hidden = !info.motion || Boolean(reduced?.matches);
    navigation();
  };
  motion();
  const observer = new ResizeObserver(() => {
    try {
      motion();
    } catch (cause) {
      console.error('OpenStudio embed: sequence layout', cause);
      failure.textContent = 'The sequence does not fit. Try a wider chart.';
    }
  });
  observer.observe(container);
  reduced?.addEventListener('change', motion);
  const unsubscribe = player.subscribe((state: SequenceSnapshot) => {
    const { stepId, durationMs, timeMs, ended } = state;
    playing = state.playing;
    position = timeMs;
    index = steps.findIndex((s) => s.id === stepId);
    navigation();
    play.disabled = ended;
    play.textContent = playing ? 'Pause' : 'Play';
    slider.max = String(durationMs);
    slider.value = String(timeMs);
    const elapsed = `${(timeMs / 1000).toFixed(2)} / ${durationMs / 1000} s`;
    time.textContent = elapsed;
    slider.setAttribute('aria-valuetext', elapsed);
    const step = steps[index];
    const title = step?.name ?? step?.id ?? 'Full chart';
    describe();
    if (status.textContent !== title) status.textContent = title;
  });
  return () => {
    observer.disconnect();
    unsubscribe();
    reduced?.removeEventListener('change', motion);
    controls.remove();
  };
}
