/** Keeps focus in the panel of fields visible as the keyboard changes the visual viewport. */
import { COARSE_POINTER_QUERY } from '../demo-pointer';
import { focusedScroll, settledFieldScroll } from './pinned-layout';

/** Safari can pan a quarter second after resizing, so both events must become quiet. */
export const PINNED_KEYBOARD_SETTLE_MS = 350;

type FocusView = {
  layout: () => { shown: boolean; bottom: number };
  height: () => number;
};

/** The panel's current text field, excluding its checkbox and button controls. */
function textField(side: HTMLElement): HTMLElement | null {
  const target = document.activeElement;
  if (!target || !side.contains(target)) return null;
  if (target instanceof HTMLTextAreaElement) return target;
  return target instanceof HTMLInputElement &&
    ['text', 'search', 'email', 'url', 'tel', 'password', 'number'].includes(target.type)
    ? target
    : null;
}

/** Places text focus beneath the new pin even when Safari has scrolled the panel of fields below it. */
function alignTextField(side: HTMLElement, view: FocusView) {
  const target = textField(side);
  if (!target) return;
  const top = settledFieldScroll(view.layout(), target.getBoundingClientRect());
  if (top !== 0) window.scrollBy({ top, behavior: 'instant' });
}

/** Coalesces the covered-control correction without changing an already visible control's position. */
function coveredFocus(side: HTMLElement, pinned: HTMLElement, view: FocusView) {
  let frame: number | null = null;
  const cancel = () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  };
  const reveal = () => {
    const target = document.activeElement;
    if (!(target instanceof HTMLElement) || !side.contains(target)) return;
    if (!pinned.hasAttribute('data-drawn')) return;
    const top = focusedScroll(view.layout(), target.getBoundingClientRect());
    if (top !== 0) window.scrollBy({ top, behavior: 'instant' });
  };
  const schedule = () => {
    if (frame !== null || !side.contains(document.activeElement)) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      reveal();
    });
  };
  return { cancel, reveal, schedule };
}

/** Keeps a keyboard transition open until viewport events stop or the reader takes over. */
function keyboardTransition(side: HTMLElement, view: FocusView, cancelCovered: () => void) {
  let height = view.height();
  let touching = false;
  let timer: number | null = null;
  const close = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
  };
  const restart = () => {
    if (touching || !textField(side)) return false;
    cancelCovered();
    close();
    timer = window.setTimeout(() => {
      timer = null;
      alignTextField(side, view);
    }, PINNED_KEYBOARD_SETTLE_MS);
    return true;
  };
  const resize = () => {
    const next = view.height();
    const changed = next !== height;
    height = next;
    if (touching) return true;
    return (changed || timer !== null) && restart();
  };
  const touch = (event: TouchEvent) => {
    touching = event.touches.length > 0;
    if (touching) {
      cancelCovered();
      close();
    }
  };
  return {
    close,
    focus: () => window.matchMedia(COARSE_POINTER_QUERY).matches && restart(),
    resize,
    scroll: () => timer !== null && restart(),
    touch,
  };
}

/** Watches focus and viewport events while a working chart's panel is in view, releasing pending work. */
export function watchPinnedFocus(side: HTMLElement, pinned: HTMLElement, view: FocusView) {
  const covered = coveredFocus(side, pinned, view);
  const keyboard = keyboardTransition(side, view, covered.cancel);
  const scroll = () => {
    keyboard.scroll();
  };
  const resize = () => {
    if (!keyboard.resize()) covered.schedule();
  };
  const focus = () => {
    covered.reveal();
    if (!keyboard.focus()) covered.schedule();
  };
  const cancel = () => {
    covered.cancel();
    keyboard.close();
  };
  const viewport = window.visualViewport;
  const resizeTarget = viewport ?? window;
  side.addEventListener('focusin', focus);
  side.addEventListener('focusout', cancel);
  resizeTarget.addEventListener('resize', resize);
  viewport?.addEventListener('scroll', scroll, { passive: true });
  document.addEventListener('pointerdown', cancel, { passive: true });
  const touchEvents = ['touchstart', 'touchend', 'touchcancel'] as const;
  for (const event of touchEvents)
    document.addEventListener(event, keyboard.touch, { passive: true });
  if (!keyboard.focus()) covered.schedule();
  return () => {
    cancel();
    side.removeEventListener('focusin', focus);
    side.removeEventListener('focusout', cancel);
    resizeTarget.removeEventListener('resize', resize);
    viewport?.removeEventListener('scroll', scroll);
    document.removeEventListener('pointerdown', cancel);
    for (const event of touchEvents) document.removeEventListener(event, keyboard.touch);
  };
}
