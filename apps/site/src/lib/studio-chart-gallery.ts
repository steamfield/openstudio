/** Read-only gallery and column readers shared with the editor's Chart type tab. */
import type { DesignQuestion } from '@opendata-ai/openchart-core';
import { deriveChartType } from '@openstudio/core/chart-type';
import { autoAssign, profileColumns, readAssignment } from '@openstudio/core/chart-types/assign';
import { chartTypeDef, GALLERY_GROUPS } from '@openstudio/core/chart-types/registry';
import { suggestChartTypes } from '@openstudio/core/chart-types/suggest';
import { encodingRows } from '@openstudio/core/composition';
import { columnInputSpec } from '@openstudio/core/operations/columns';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { chartOf } from '@openstudio/core/spec-kind';

export type { DesignQuestion };

export function galleryOf(project: StudioProject, question?: DesignQuestion) {
  const input = columnInputSpec(project);
  const profile = profileColumns(input);
  const current = deriveChartType(project.spec);
  const assignment = readAssignment(project.spec, project.recipe);
  const tile = (id: (typeof GALLERY_GROUPS)[number]['types'][number]) => {
    const def = chartTypeDef(id)!;
    return { id, name: def.name, disabledReason: def.fits(profile) };
  };
  return {
    current,
    smallMultiples: Boolean(chartTypeDef(current)?.smallMultiples),
    assignment,
    notes: chartOf(project.spec)?.annotations ?? [],
    groups: GALLERY_GROUPS.map((group) => ({ name: group.name, tiles: group.types.map(tile) })),
    suggestions: suggestChartTypes(profile, question, encodingRows(input)).slice(0, 3).map(tile),
    roles: (chartTypeDef(current)?.roles ?? []).map((role) => ({
      ...role,
      columns: profile.columns
        .filter(
          (column) =>
            role.id === 'labels' ||
            role.id === 'groupBy' ||
            (role.accepts.includes(column.type) &&
              !Object.entries(assignment).some(
                ([id, columns]) => id !== role.id && columns.includes(column.field),
              )),
        )
        .map(({ field }) => field),
    })),
  };
}

/** Suggestions keep the author's assignments where they fit, as in Suggestions.tsx. */
export function suggestionCall(project: StudioProject, type: string): OperationCall | null {
  const def = chartTypeDef(type as ReturnType<typeof deriveChartType>);
  if (!def) return null;
  const input = columnInputSpec(project);
  return {
    name: 'chartType.choose',
    input:
      type === deriveChartType(project.spec)
        ? { type }
        : {
            type,
            assignment: autoAssign(
              def,
              profileColumns(input),
              encodingRows(input),
              readAssignment(project.spec, project.recipe),
            ),
          },
  };
}
