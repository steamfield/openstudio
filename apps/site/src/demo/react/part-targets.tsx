/**
 * Press targets over the parts of a drawn chart: one button per part, laid
 * exactly over where OpenChart drew it. They are how the demo pointer clicks a
 * part of the chart (the player finds controls by role and name, and OpenChart
 * draws parts as SVG), and how a keyboard reader selects one: each target is
 * focusable and shows the focus ring around its part. They are transparent and,
 * unless marked pressable, let the mouse through, so a reader's own click
 * lands on OpenChart's chart.
 * They draw nothing over the chart and never move with it.
 */
import '../styles/part-targets.css';

/** A box in the island's coordinates, in CSS pixels. */
export type TargetBox = { left: number; top: number; width: number; height: number };

/**
 * One part a reader or the pointer can press. A `pressable` target also takes
 * the mouse (for an action the chart itself has no gesture for); the rest let
 * it through to the chart.
 */
export type PartTarget = {
  id: string;
  name: string;
  box: TargetBox;
  onPress: () => void;
  pressable?: boolean;
};

/** `rect` (viewport coordinates) as a box inside `root`. */
export function boxWithin(root: Element, rect: DOMRect | TargetBox): TargetBox {
  const origin = root.getBoundingClientRect();
  const left = 'x' in rect ? rect.x : rect.left;
  const top = 'y' in rect ? rect.y : rect.top;
  return {
    left: left - origin.left,
    top: top - origin.top,
    width: rect.width,
    height: rect.height,
  };
}

/**
 * A box of `size` CSS pixels centred on the chart point (`x`, `y`), given in
 * the drawn SVG's own coordinates, as a box inside `root`.
 */
export function boxAroundPoint(
  root: Element,
  svg: SVGSVGElement,
  point: { x: number; y: number },
  size: number,
): TargetBox {
  const rect = svg.getBoundingClientRect();
  const viewWidth = svg.viewBox.baseVal?.width || rect.width;
  const scale = rect.width / viewWidth;
  const centre = boxWithin(root, {
    left: rect.left + point.x * scale,
    top: rect.top + point.y * scale,
    width: 0,
    height: 0,
  });
  return {
    left: centre.left - size / 2,
    top: centre.top - size / 2,
    width: size,
    height: size,
  };
}

/** The targets, positioned over the chart; render inside the island's `position: relative` root. */
export function PartTargets({ targets, label }: { targets: readonly PartTarget[]; label: string }) {
  return (
    <fieldset className="part-targets" aria-label={label}>
      {targets.map((target) => (
        <button
          key={target.id}
          type="button"
          className="part-target"
          data-pressable={target.pressable ? '' : undefined}
          aria-label={target.name}
          style={{
            left: `${target.box.left}px`,
            top: `${target.box.top}px`,
            width: `${target.box.width}px`,
            height: `${target.box.height}px`,
          }}
          onClick={target.onPress}
        />
      ))}
    </fieldset>
  );
}
