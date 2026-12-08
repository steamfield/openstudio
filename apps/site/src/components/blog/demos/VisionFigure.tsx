/**
 * The vision figure's island: the chart under a "Color vision" radiogroup
 * (Typical, Protanopia, Deuteranopia, Tritanopia). Each option redraws the
 * same chart with the palette as that kind of color vision sees it
 * (vision.ts). See SwitchFigure for the pointer's beat and the hand-over.
 */
import { type ReactNode, useMemo } from 'react';
import { type StudioProject, specFor } from '../../../lib/studio-demo';
import type { FigureHeights } from './FigureStage';
import { SwitchFigure } from './SwitchFigure';
import { simulatedSpec, VISION_GROUP_LABEL, VISION_OPTIONS } from './vision';

export type VisionFigureProps = {
  project: StudioProject;
  heights: FigureHeights;
  /** The Typical view's build-time stills. */
  children?: ReactNode;
};

/** The island. */
export function VisionFigure({ project, heights, children }: VisionFigureProps) {
  const options = useMemo(() => {
    const spec = specFor(project);
    return VISION_OPTIONS.map(({ label, type }) => ({ label, spec: simulatedSpec(spec, type) }));
  }, [project]);
  return (
    <SwitchFigure
      groupLabel={VISION_GROUP_LABEL}
      options={options}
      demoId="blog/vision"
      heights={heights}
    >
      {children}
    </SwitchFigure>
  );
}
