/**
 * The body both switching figures share (toggle and vision): a segmented
 * control over a live chart. Choosing an option updates the chart in place, so
 * OpenChart's transition plays. With motion on, the demo pointer presses each
 * option once when the figure first scrolls into view and then rests on the
 * first; any reader input stops it at once, and Replay plays it again. Without
 * motion, or before hydration, the figure is the first option's still, under an
 * empty row that holds the control's room so it arrives without moving the page.
 */
import { type ReactNode, useMemo, useRef, useState } from 'react';
import {
  DemoControl,
  type DemoHandlers,
  DemoPointer,
  SegmentedRow,
  useDemo,
  useHydrated,
  useLiveChart,
} from '../../../demo';
import type { SupportedSpec } from '../../../lib/studio-demo';
import { type FigureHeights, FigureStage } from './FigureStage';
import { switchScript } from './switch-script';

/** One option of the control and the spec the chart shows under it. */
export type SwitchOption = { label: string; spec: SupportedSpec };

export type SwitchFigureProps = {
  /** The segmented control's accessible name. */
  groupLabel: string;
  /** At least two, with distinct labels; the first is what the server renders. */
  options: readonly SwitchOption[];
  /** The analytics id and the name logged errors use. */
  demoId: string;
  heights: FigureHeights;
  /** The first option's build-time stills. */
  children?: ReactNode;
};

/** True for a spec the table renderer draws, which sizes its own height. */
function isTable(spec: SupportedSpec): boolean {
  return 'type' in spec && spec.type === 'table';
}

/** The height a chart spec sets for itself, if it does; a table sizes its own. */
function specHeight(spec: SupportedSpec): number | undefined {
  const { height } = spec as { height?: unknown };
  return !isTable(spec) && typeof height === 'number' && height > 0 ? height : undefined;
}

/** The control, the chart and the pointer's beat. */
export function SwitchFigure({
  groupLabel,
  options,
  demoId,
  heights,
  children,
}: SwitchFigureProps) {
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const [index, setIndex] = useState(0);
  const current = options[index] ?? options[0];
  const live = useLiveChart(host, hydrated && current ? current.spec : null, {
    label: demoId,
    waitForEntrance: false,
  });
  const handlers: DemoHandlers = {
    reset: () => setIndex(0),
    showEnd: () => setIndex(0),
    settle: live.settle,
  };
  const script = useMemo(() => switchScript(options.map(({ label }) => label)), [options]);
  const player = useDemo(root, script, handlers, { id: demoId, label: demoId });
  if (!current) return null;
  return (
    <div ref={root} className="blog-figure-live">
      {hydrated && live.state !== 'failed' ? (
        <div className="blog-figure-toolbar">
          <SegmentedRow
            legend={groupLabel}
            options={options.map(({ label }) => ({ value: label, label }))}
            value={current.label}
            onChange={(label) => {
              const next = options.findIndex((option) => option.label === label);
              if (next >= 0) setIndex(next);
            }}
          />
          <DemoControl player={player} />
        </div>
      ) : !hydrated ? (
        <div className="blog-figure-toolbar blog-figure-toolbar-reserve" aria-hidden="true" />
      ) : null}
      <FigureStage
        hostRef={host}
        hydrated={hydrated}
        state={live.state}
        heights={heights}
        hostHeight={specHeight(current.spec)}
        selfSized={isTable(current.spec)}
      >
        {children}
      </FigureStage>
      <DemoPointer player={player} />
    </div>
  );
}
