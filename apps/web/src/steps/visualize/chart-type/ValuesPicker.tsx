/** Values selection from the tab's current assignment and assignable columns. */

import { deriveChartType } from '@openstudio/core/chart-type';
import { chartTypeDef } from '@openstudio/core/chart-types/registry';
import { encodingRows } from '@openstudio/core/composition';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { Button, Field, MultiSelect, Select } from '../../../ui';
import { fieldOptions } from '../../field-options';
import type { ColumnsSectionProps } from './ColumnsSection';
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
  const type = deriveChartType(spec);
  const comparison = type === 'column' ? 'grouped-column' : 'grouped-bar';
  const role = chartTypeDef(type)?.roles.find((role) => role.id === 'values');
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
      input: { type, assignment: { ...assignment, values: columns } },
    });
  };
  if (role.stacks && !assignment.groupBy?.length)
    return (
      <MultiSelect
        label={role.label}
        options={columns.map((field) => ({ id: field, name: field }))}
        selected={selected}
        onChange={choose}
        description={MULTIPLE}
      />
    );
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
      {(type === 'bar' || type === 'column') &&
        assignment.labels?.length === 1 &&
        selected.length === 1 &&
        columns.includes(selected[0]) &&
        columns.length > 1 && (
          <CompareValues
            name={chartTypeDef(comparison)!.name}
            columns={columns}
            current={selected[0]}
            onCompare={(values) =>
              propose({
                name: 'chartType.choose',
                input: { type: comparison, assignment: { labels: assignment.labels, values } },
              })
            }
          />
        )}
    </>
  );
}

/** Name the pair when unambiguous. Otherwise let the author pick which measure to add. */
function CompareValues({
  name,
  columns,
  current,
  onCompare,
}: {
  name: string;
  columns: string[];
  current: string;
  onCompare(values: string[]): void;
}) {
  if (columns.length === 2)
    return (
      <Button variant="ghost" wrap onPress={() => onCompare(columns)}>
        <span className="wrap-anywhere">
          Compare {columns[0]} and {columns[1]} in {name}
        </span>
      </Button>
    );
  return (
    <Field label="Compare with" help={`Choose a second column to switch to ${name}.`}>
      <Select
        label="Compare with"
        options={columns
          .filter((field) => field !== current)
          .map((field) => ({ value: field, label: field }))}
        value={null}
        onChange={(other) =>
          onCompare(columns.filter((field) => field === current || field === other))
        }
        placeholder="Choose a column"
      />
    </Field>
  );
}
