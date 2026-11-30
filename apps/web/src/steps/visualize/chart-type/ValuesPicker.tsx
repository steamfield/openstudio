/** Values selection from the tab's current assignment and assignable columns. */

import { deriveChartType } from '@openstudio/core/chart-type';
import { chartTypeDef } from '@openstudio/core/chart-types/registry';
import type { ColumnAssignment, ColumnProfile } from '@openstudio/core/chart-types/types';
import { encodingRows } from '@openstudio/core/composition';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import type { EditorCommands } from '../../../editor/commands/commands';
import { Field, MultiSelect, Select } from '../../../ui';
import { fieldOptions } from '../../field-options';
import { roleColumns } from './columns';
import type { useCommitFailure } from './useCommitFailure';

const VALUES_HELP = 'Choose several columns to draw one series for each.';

/**
 * The chart, column choices, commands and shared refusal state supplied by ColumnsSection.
 * @throws Never.
 */
export interface ValuesPickerProps {
  spec: SupportedSpec;
  profile: ColumnProfile;
  assignment: ColumnAssignment;
  commands: EditorCommands;
  commit: ReturnType<typeof useCommitFailure>;
}

/**
 * Commits the full Values selection and shows the current assignment.
 * @throws Never.
 */
export function ValuesPicker({ spec, profile, assignment, commands, commit }: ValuesPickerProps) {
  const role = chartTypeDef(deriveChartType(spec))?.roles.find((role) => role.id === 'values');
  if (!role) return null;
  const columns = roleColumns(role, profile, assignment);
  const selected = assignment.values ?? [];
  const choose = (columns: string[]) => {
    const call = {
      name: 'columns.set',
      input: { role: 'values', columns },
    } satisfies TypedOperationCall;
    commit.attempt(() => commands.applyInDialog(call), {
      name: 'chartType.choose',
      input: { type: deriveChartType(spec), assignment: { ...assignment, values: columns } },
    });
  };
  if (role.stacks && !assignment.groupBy?.length)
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
