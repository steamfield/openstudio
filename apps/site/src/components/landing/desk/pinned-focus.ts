/** Keeps inspector focus visible as the keyboard changes the visual viewport. */
import { focusedScroll, settledFieldScroll } from './pinned-layout';

/** Quiet interval after the last viewport resize before placing a focused text field. */
export const PINNED_KEYBOARD_SETTLE_MS = 100;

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

/** Places text focus beneath the new pin even when Safari has scrolled the inspector below it. */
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
    if (pinned.hidden || !pinned.hasAttribute('data-drawn')) return;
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

/** Debounces height changes while preserving ordinary viewport events for covered controls. */
function settledHeight(side: HTMLElement, view: FocusView, cancelCovered: () => void) {
  let height = view.height();
  let timer: number | null = null;
  const cancel = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
  };
  const resize = () => {
    const next = view.height();
    const changed = next !== height;
    height = next;
    if (!textField(side)) {
      cancel();
      return false;
    }
    if (!changed && timer === null) return false;
    cancelCovered();
    cancel();
    timer = window.setTimeout(() => {
      timer = null;
      alignTextField(side, view);
    }, PINNED_KEYBOARD_SETTLE_MS);
    return true;
  };
  return { cancel, resize, pending: () => timer !== null };
}

/** Watches focus and viewport events for one docked, working chart and releases all pending work. */
export function watchPinnedFocus(side: HTMLElement, pinned: HTMLElement, view: FocusView) {
  const covered = coveredFocus(side, pinned, view);
  const keyboard = settledHeight(side, view, covered.cancel);
  const scroll = () => {
    if (!keyboard.pending()) covered.schedule();
  };
  const resize = () => {
    if (!keyboard.resize()) covered.schedule();
  };
  const focus = () => {
    if (keyboard.pending()) return;
    covered.reveal();
    covered.schedule();
  };
  const blur = () => {
    covered.cancel();
    keyboard.cancel();
  };
  const viewport = window.visualViewport;
  const resizeTarget = viewport ?? window;
  side.addEventListener('focusin', focus);
  side.addEventListener('focusout', blur);
  resizeTarget.addEventListener('resize', resize);
  viewport?.addEventListener('scroll', scroll, { passive: true });
  covered.schedule();
  return () => {
    blur();
    side.removeEventListener('focusin', focus);
    side.removeEventListener('focusout', blur);
    resizeTarget.removeEventListener('resize', resize);
    viewport?.removeEventListener('scroll', scroll);
  };
}
