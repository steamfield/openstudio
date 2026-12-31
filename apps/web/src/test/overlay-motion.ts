import { expect, onTestFinished } from 'vitest';

/** Let the open overlay reach its resting position before measuring or scrolling to an option. */
export async function settleOverlays(): Promise<void> {
  await Promise.all(
    document
      .getAnimations()
      .filter(
        (animation) =>
          animation instanceof CSSAnimation && animation.animationName === 'overlay-enter',
      )
      .map((animation) => animation.finished),
  );
}

/** Pause the next exit so the test can reopen the control before unmount. */
export function holdOverlayExit() {
  const paused = new Set<Animation>();
  function pause(event: AnimationEvent) {
    if (event.animationName !== 'overlay-exit' || !(event.target instanceof Element)) return;
    for (const animation of event.target.getAnimations()) {
      if (animation instanceof CSSAnimation && animation.animationName === event.animationName) {
        animation.pause();
        paused.add(animation);
      }
    }
  }
  document.addEventListener('animationstart', pause);
  onTestFinished(() => {
    document.removeEventListener('animationstart', pause);
    for (const animation of paused) if (animation.playState === 'paused') animation.finish();
  });
  return () => expect.poll(() => paused.size).toBeGreaterThan(0);
}
