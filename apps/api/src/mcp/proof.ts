/** Geometry checks run at the same effective spec and layout input as the delivered file. */
import { StaticPNGError } from '@opendata-ai/openchart-vanilla/static-png';
import { ProjectFormatError } from '@openstudio/core/errors';
import type { StudioProject } from '@openstudio/core/project';
import { imageFrame } from '@openstudio/core/render-report/frames';
import type { MeasureText, ReportFrame, ReportSize } from '@openstudio/core/render-report/report';
import { tableOf } from '@openstudio/core/spec-kind';
import { staticColumns } from '@openstudio/core/table/static-image';
import { renderRefusal } from './map-weight';
import { pictureSize, svgBounds } from './picture-size';
import type { RenderDeps } from './run';
import { tablePictureNotes } from './table-summary';

/**
 * Use the layout already compiled for charts and maps. A table's image height is
 * known only after drawing its static cells, including the full sorted body.
 * @throws When OpenChart cannot compile the checked chart. renderReport surfaces the failure.
 */
export function exportProof(project: StudioProject, render: RenderDeps, measure: MeasureText) {
  const refused = renderRefusal(project);
  return (size: ReportSize): ReportFrame => {
    const unavailable = (message: string) => ({
      spec: project.spec,
      dimensions: size,
      caption: () =>
        `${size.id} (${size.width} x ${size.height} px check viewport). Image unavailable. ${message}`,
    });
    if (refused) return unavailable(refused);
    try {
      const frame = imageFrame(project, size.id, measure);
      const { spec, dimensions } = frame;
      const table = tableOf(spec);
      const drawn = table ? svgBounds(render.svg(spec, dimensions, false)) : undefined;
      const scope = tablePictureNotes(project, dimensions.width)
        .map((note) => note.text)
        .join(' ');
      return {
        spec,
        dimensions,
        tableColumns: table ? staticColumns(table, dimensions.width) : undefined,
        caption: (layout) => {
          const bounds = drawn ?? layout;
          if (!bounds) return `${size.id} check viewport. Image dimensions unavailable.`;
          return [`${size.id} · ${pictureSize(frame, bounds)}`, scope].filter(Boolean).join(' ');
        },
      };
    } catch (error) {
      if (error instanceof ProjectFormatError || error instanceof StaticPNGError)
        return unavailable(error.message);
      throw error;
    }
  };
}
