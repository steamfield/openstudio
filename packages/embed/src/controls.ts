import type { EmbedDocument } from '@openstudio/core/embed-document';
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
  const steps = [{ id: 'intro', name: 'Intro' }, ...(chart.sequence?.steps ?? [])];
  let index = -1;
  let playing = false;
  const button = (label: string, run: () => void) => {
    const b = root.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'font:inherit;padding:4px 8px;cursor:pointer';
    b.onclick = run;
    controls.append(b);
    return b;
  };
  const play = button('Play', () => (playing ? player.pause() : player.play()));
  const replay = button('Replay', () => player.replay());
  const previous = button('Previous step', () =>
    index > 0 ? player.goTo(steps[index - 1].id) : player.showBase(),
  );
  const next = button('Next step', () => player.goTo(steps[index + 1].id));
  button('Show full chart', () => player.showBase());
  const slider = root.createElement('input');
  slider.type = 'range';
  slider.min = '0';
  slider.step = '1';
  slider.style.cssText = 'flex:1 1 160px;min-width:0';
  slider.setAttribute('aria-label', 'Sequence time');
  slider.oninput = () => player.seek(slider.valueAsNumber);
  const time = root.createElement('span');
  const status = root.createElement('span');
  status.setAttribute('role', 'status');
  status.style.flexBasis = '100%';
  controls.append(slider, time, status);
  container.append(controls);
  const reduced = root.defaultView?.matchMedia('(prefers-reduced-motion: reduce)');
  const motion = () => {
    play.hidden =
      replay.hidden =
      slider.hidden =
        chart.spec.animation === false || Boolean(reduced?.matches);
  };
  motion();
  reduced?.addEventListener('change', motion);
  const unsubscribe = player.subscribe((state: SequenceSnapshot) => {
    const { stepId, durationMs, timeMs, ended } = state;
    playing = state.playing;
    index = steps.findIndex((s) => s.id === stepId);
    previous.disabled = index < 0;
    next.disabled = index === steps.length - 1;
    play.disabled = ended;
    play.textContent = playing ? 'Pause' : 'Play';
    slider.max = String(durationMs);
    slider.value = String(timeMs);
    const elapsed = `${(timeMs / 1000).toFixed(2)} / ${durationMs / 1000} s`;
    time.textContent = elapsed;
    slider.setAttribute('aria-valuetext', elapsed);
    const step = steps[index];
    const title = step?.name ?? step?.id ?? 'Full chart';
    if (status.textContent !== title) status.textContent = title;
  });
  return () => {
    unsubscribe();
    reduced?.removeEventListener('change', motion);
    controls.remove();
  };
}
