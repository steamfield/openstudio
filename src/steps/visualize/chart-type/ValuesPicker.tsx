/** Values selection and the assignable columns before the Columns-owned stack. */

import { deriveChartType } from '../../../core/chart-type';
import { profileColumns, readAssignment } from '../../../core/chart-types/assign';
import { chartTypeDef } from '../../../core/chart-types/registry';
import type { ColumnAssignment, ColumnProfile, RoleDef } from '../../../core/chart-types/types';
import { encodingRows } from '../../../core/composition';
import { hiddenColumns, withoutColumns } from '../../../core/last-good-rows';
import type { StudioProject } from '../../../core/project';
import { runRecipe } from '../../../core/recipe/run';
import type { RecipeStep } from '../../../core/recipe/types';
import type { SupportedSpec } from '../../../core/spec-kind';
import type { EditorCommands } from '../../../editor/commands/commands';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, MultiSelect, Select } from '../../../ui';
import { fieldOptions } from '../../field-options';
import type { useCommitFailure } from './useCommitFailure';

const VALUES_HELP = 'Choose several columns to draw one series for each.';

/**
 * The chart, recipe, commands and shared refusal state supplied by ColumnsSection.
 * @throws Never.
 */
export interface ValuesPickerProps {
  spec: SupportedSpec;
  recipe: readonly RecipeStep[];
  commands: EditorCommands;
  commit: ReturnType<typeof useCommitFailure>;
}

/**
 * Commits the full Values selection and reads it back from the chart and recipe.
 * @throws {ProjectFormatError} When the Data-owned recipe cannot run.
 * @throws {TypeError} When recipe cells cannot be converted or serialized.
 */
export function ValuesPicker({ spec, recipe, commands, commit }: ValuesPickerProps) {
  const { state } = useEditor();
  const role = chartTypeDef(deriveChartType(spec))?.roles.find((role) => role.id === 'values');
  if (!role) return null;
  const assignment = readAssignment(spec, recipe);
  const columns = roleColumns(role, columnProfile(state.history.present), assignment);
  const selected = assignment.values ?? [];
  const choose = (columns: string[]) =>
    commit.attempt(() =>
      commands.applyInDialog({
        name: 'columns.set',
        input: { role: 'values', columns },
      }),
    );
  if (role.stacks)
    return (
      <MultiSelect
        label={role.label}
        options={columns.map((field) => ({ id: field, name: field }))}
        selected={selected}
        onChange={choose}
        description={VALUES_HELP}
      />
    );
  return (
    <Field label={role.label} help={VALUES_HELP}>
      <Select
        label={role.label}
        options={fieldOptions(encodingRows(spec), spec.fields, columns)}
        value={selected[0] ?? null}
        onChange={(column) => choose([column])}
        placeholder="Choose a column"
      />
    </Field>
  );
}

/**
 * Profiles the author's columns, keeping the generated Series and Value out of the pickers.
 * @throws {ProjectFormatError} When the Data-owned recipe cannot run.
 * @throws {TypeError} When recipe cells cannot be converted or serialized.
 */
export function columnProfile(project: StudioProject): ColumnProfile {
  if (!project.recipe.some((step) => step.kind === 'stack' && step.owner === 'columns'))
    return profileColumns(project.spec);
  const recipe = project.recipe.filter((step) => step.owner !== 'columns');
  const rows = runRecipe(project.source, recipe, project.sourceKey);
  return profileColumns({
    ...project.spec,
    data: withoutColumns(rows, hiddenColumns(project)),
    fields: { ...project.spec.fields, ...project.sourceFields },
  });
}

/**
 * Numeric roles exclude occupied columns; category choices reach the operation's refusals.
 * @throws Never.
 */
export function roleColumns(
  role: RoleDef,
  profile: ColumnProfile,
  assignment: ColumnAssignment,
): string[] {
  if (role.id === 'labels' || role.id === 'groupBy')
    return profile.columns.map((column) => column.field);
  const occupied = Object.entries(assignment)
    .filter(([id]) => id !== role.id)
    .flatMap(([, columns]) => columns);
  return profile.columns
    .filter((column) => role.accepts.includes(column.type) && !occupied.includes(column.field))
    .map((column) => column.field);
}
