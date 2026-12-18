/** Geometry checks run at the same effective spec and layout input as the delivered file. */
import { StaticPNGError } from '@opendata-ai/openchart-vanilla/static-png';
import { ProjectFormatError } from '@openstudio/core/errors';
import type { StudioProject } from '@openstudio/core/project';
import { imageFrame } from '@openstudio/core/render-report/frames';
import type { MeasureText, ReportFrame, ReportSize } from '@openstudio/core/render-report/report';
import { tableOf } from '@openstudio/core/spec-kind';
import { staticColumns } from '@openstudio/core/table/static-image';
import { pictureLeftOut, renderRefusal } from './map-weight';
import { pictureSize } from './picture-size';
import type { RenderDeps } from './run';
import { tablePictureNotes } from './table-summary';

/**
 * Measure the standalone SVG. A successful layout alone cannot confirm that
 * authored colors resolve without page CSS. Keep large maps on demand.
 * @throws When OpenChart cannot compile the checked chart. renderReport surfaces the failure.
 */
export function exportProof(project: StudioProject, render: RenderDeps, measure: MeasureText) {
  const refused = renderRefusal(project);
  const deferred = !refused && pictureLeftOut(project);
  return (size: ReportSize): ReportFrame => {
    const viewport = (message: string) => ({
      spec: project.spec,
      dimensions: size,
      caption: `${size.id} (${size.width} x ${size.height} px check viewport). ${message}`,
    });
    if (refused) return viewport(`Image unavailable. ${refused}`);
    if (deferred) return viewport('Image not checked. Use render_chart for a map this large.');
    try {
      const frame = imageFrame(project, size.id, measure);
      const { spec, dimensions } = frame;
      const table = tableOf(spec);
      const { bounds } = render.svg(spec, dimensions, false);
      const scope = tablePictureNotes(project, dimensions.width)
        .map((note) => note.text)
        .join(' ');
      return {
        spec,
        dimensions,
        tableColumns: table ? staticColumns(table, dimensions.width) : undefined,
        caption: [`${size.id} · ${pictureSize(frame, bounds)}`, scope].filter(Boolean).join(' '),
      };
    } catch (error) {
      if (error instanceof ProjectFormatError || error instanceof StaticPNGError)
        return viewport(`Image unavailable. ${error.message}`);
      throw error;
    }
  };
}
