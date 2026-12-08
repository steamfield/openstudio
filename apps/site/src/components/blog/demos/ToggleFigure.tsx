/**
 * The toggle figure's island: a chart or table that switches between the
 * post's views under a segmented control named by the figure. A view may be a
 * table; the live drawing mounts again when the kind changes and updates in
 * place otherwise. See SwitchFigure for the pointer's beat and the reader's
 * hand-over.
 */
import { type ReactNode, useMemo } from 'react';
import { type StudioProject, specFor } from '../../../lib/studio-demo';
import type { FigureHeights } from './FigureStage';
import { SwitchFigure } from './SwitchFigure';

export type ToggleFigureProps = {
  groupLabel: string;
  /** Each view's label and the project made from its spec; labels are distinct. */
  views: { label: string; project: StudioProject }[];
  heights: FigureHeights;
  /** The first view's build-time stills. */
  children?: ReactNode;
};

/** The island. */
export function ToggleFigure({ groupLabel, views, heights, children }: ToggleFigureProps) {
  const options = useMemo(
    () => views.map(({ label, project }) => ({ label, spec: specFor(project) })),
    [views],
  );
  return (
    <SwitchFigure groupLabel={groupLabel} options={options} demoId="blog/toggle" heights={heights}>
      {children}
    </SwitchFigure>
  );
}
