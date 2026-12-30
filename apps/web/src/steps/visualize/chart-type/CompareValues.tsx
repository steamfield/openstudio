/** Compares a Bar or Column's one value with another number column, for Chart type and Refine. */

import { deriveChartType } from '@openstudio/core/chart-type';
import { chartTypeDef } from '@openstudio/core/chart-types/registry';
import { Button, Field, Select } from '../../../ui';
import type { ColumnsSectionProps } from './ColumnsSection';
import { roleColumns } from './columns';

const GROUPED = { bar: 'grouped-bar', column: 'grouped-column' } as const;

/** The value a chart plots and the grouped type that can show it beside another column. */
export interface Comparison {
  /** The grouped chart type a comparison switches to. */
  type: (typeof GROUPED)[keyof typeof GROUPED];
  /** The Labels columns, which the comparison keeps. */
  labels: string[];
  /** Every column Values accepts, in data order, including `current`. */
  columns: string[];
  /** The one column the chart plots. */
  current: string;
}

/**
 * Reads the comparison a chart offers, or null when it is not a Bar or Column with one label,
 * one value and at least one other column to compare.
 * @throws Never.
 */
export function comparisonOf({
  spec,
  profile,
  assignment,
}: Pick<ColumnsSectionProps, 'spec' | 'profile' | 'assignment'>): Comparison | null {
  const type = deriveChartType(spec);
  if (type !== 'bar' && type !== 'column') return null;
  const role = chartTypeDef(type)?.roles.find((role) => role.id === 'values');
  const { labels, values } = assignment;
  if (!role || labels?.length !== 1 || values?.length !== 1) return null;
  const columns = roleColumns(role, profile, assignment);
  const [current] = values;
  if (columns.length < 2 || !columns.includes(current)) return null;
  return { type: GROUPED[type], labels, columns, current };
}

/**
 * Names the pair when there are only two columns. Otherwise the author picks which one to add.
 * @throws Never.
 */
export function CompareValues({
  comparison: { type, labels, columns, current },
  propose,
}: {
  comparison: Comparison;
  propose: ColumnsSectionProps['propose'];
}) {
  const name = chartTypeDef(type)?.name;
  const compare = (values: string[], target: Comparison['type'] | 'stacked-bar' = type) =>
    propose({ name: 'chartType.choose', input: { type: target, assignment: { labels, values } } });
  if (columns.length === 2)
    return (
      <>
        <Button variant="ghost" wrap onPress={() => compare(columns)}>
          <span className="wrap-anywhere">
            Compare {columns[0]} and {columns[1]} in {name}
          </span>
        </Button>
        {type === 'grouped-bar' && (
          <Button variant="ghost" wrap onPress={() => compare(columns, 'stacked-bar')}>
            <span className="wrap-anywhere">
              Stack {columns[0]} and {columns[1]} in Stacked bar
            </span>
          </Button>
        )}
      </>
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
          compare(columns.filter((field) => field === current || field === other))
        }
        placeholder="Choose a column"
      />
    </Field>
  );
}
