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
