/** Values selection from the tab's current assignment and assignable columns. */

import { deriveChartType } from '@openstudio/core/chart-type';
import { chartTypeDef } from '@openstudio/core/chart-types/registry';
import { encodingRows } from '@openstudio/core/composition';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { brokenSteps } from '@openstudio/core/recipe/broken';
import { namesText } from '@openstudio/core/replace-notice';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Field, MultiSelect, Select } from '../../../ui';
import { fieldOptions } from '../../field-options';
import type { ColumnsSectionProps } from './ColumnsSection';
import { CompareValues, comparisonOf } from './CompareValues';
import { roleColumns } from './columns';

const SINGLE = 'Choose one column. Changing it replaces the current value.';
const MULTIPLE = 'Choose several columns to draw one series for each.';

/**
 * Commits the full Values selection and shows the current assignment.
 * @throws Never.
 */
export function ValuesPicker({
  spec,
  profile,
  assignment,
  commands,
  commit,
  propose,
}: ColumnsSectionProps) {
  const { state, stalePreparation } = useEditor();
  const { source, recipe } = state.history.present;
  const type = deriveChartType(spec);
  const role = chartTypeDef(type)?.roles.find((role) => role.id === 'values');
  if (!role) return null;
  const columns = roleColumns(role, profile, assignment);
  const selected = assignment.values ?? [];
  const missing = selected.filter((field) => !columns.includes(field));
  const comparison = comparisonOf({ spec, profile, assignment });
  const choose = (columns: string[]) => {
    const call = {
      name: 'columns.set',
      input: { role: 'values', columns },
    } satisfies TypedOperationCall;
    commit.attempt(() => commands.applyInDialog(call), {
      name: 'chartType.choose',
      input: { type, assignment: { ...assignment, values: columns } },
    });
  };
  if (role.stacks && !assignment.groupBy?.length) {
    const broken = stalePreparation
      ? brokenSteps(source, recipe).find(
          ({ step }) => step.kind === 'stack' && step.owner === 'columns',
        )
      : undefined;
    const remaining = selected.filter((field) => columns.includes(field));
    return (
      <>
        {broken?.missing.length && remaining.length > 0 ? (
          <Button wrap onPress={() => choose(remaining)}>
            Use {namesText(remaining)} without {namesText(broken.missing)}
          </Button>
        ) : null}
        <MultiSelect
          label={role.label}
          options={[
            ...columns.map((field) => ({ id: field, name: field })),
            ...missing.map((field) => ({ id: field, name: `${field} (missing)` })),
          ]}
          selected={selected}
          onChange={(values) => choose(values.filter((value) => columns.includes(value)))}
          description={MULTIPLE}
        />
      </>
    );
  }
  return (
    <>
      <Field label={role.label} help={SINGLE}>
        <Select
          label={role.label}
          options={fieldOptions(encodingRows(spec), spec.fields, columns)}
          value={selected[0] ?? null}
          onChange={(column) => choose([column])}
          placeholder="Choose a column"
        />
      </Field>
      {comparison && <CompareValues comparison={comparison} propose={propose} />}
    </>
  );
}
