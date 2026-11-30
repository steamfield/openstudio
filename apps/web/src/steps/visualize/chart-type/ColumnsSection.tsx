/** The current chart type's column assignments. */
import { deriveChartType } from '@openstudio/core/chart-type';
import { chartTypeDef } from '@openstudio/core/chart-types/registry';
import type { ColumnAssignment, ColumnProfile, RoleDef } from '@openstudio/core/chart-types/types';
import { encodingRows } from '@openstudio/core/composition';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';
import type { EditorCommands } from '../../../editor/commands/commands';
import { Field, Select, Switch } from '../../../ui';
import { fieldOptions, NONE, withNone } from '../../field-options';
import { roleColumns } from './columns';
import type { useCommitFailure } from './useCommitFailure';
import { ValuesPicker } from './ValuesPicker';

const COLUMN_KEY_PREFIX = 'column:';

/**
 * The spec, operation commands and shared refusal state supplied by the tab.
 * @throws Never.
 */
export interface ColumnsSectionProps {
  spec: SupportedSpec;
  profile: ColumnProfile;
  assignment: ColumnAssignment;
  commands: EditorCommands;
  commit: ReturnType<typeof useCommitFailure>;
}

/**
 * Shows the current type's roles and commits each column choice immediately.
 * @throws Never.
 */
export function ColumnsSection({
  spec,
  profile,
  assignment,
  commands,
  commit,
}: ColumnsSectionProps) {
  const def = chartTypeDef(deriveChartType(spec));
  if (!def?.roles.length) return null;
  const props = { spec, profile, assignment, commands, commit };
  return (
    <div className="grid gap-2 border-b border-line p-3">
      {def.roles.map((role) =>
        role.id === 'values' ? (
          <ValuesPicker key={role.id} {...props} />
        ) : (
          <ColumnPicker key={role.id} role={role} {...props} />
        ),
      )}
      {def.smallMultiples && (
        <Switch
          label="Small multiples"
          value={Boolean(chartOf(spec)?.encoding.facet)}
          onChange={(on) => {
            const call = {
              name: 'columns.setSmallMultiples',
              input: { on },
            } satisfies TypedOperationCall;
            commit.attempt(() => commands.applyInDialog(call));
          }}
        />
      )}
    </div>
  );
}

/** Labels a single-choice role and commits its column through the shared refusal state. */
function ColumnPicker({
  role,
  spec,
  profile,
  assignment,
  commands,
  commit,
}: ColumnsSectionProps & {
  role: RoleDef;
}) {
  const fields = roleColumns(role, profile, assignment);
  const options = fieldOptions(encodingRows(spec), spec.fields, fields).map((option) => ({
    ...option,
    value: COLUMN_KEY_PREFIX + option.value,
  }));
  const selected = assignment[role.id]?.[0];
  const choose = (value: string) => {
    const call = {
      name: 'columns.set',
      input: {
        role: role.id,
        columns: value === NONE ? [] : [value.slice(COLUMN_KEY_PREFIX.length)],
      },
    } satisfies TypedOperationCall;
    commit.attempt(() => commands.applyInDialog(call), {
      name: 'chartType.choose',
      input: {
        type: deriveChartType(spec),
        assignment: { ...assignment, [role.id]: call.input.columns },
      },
    });
  };
  return (
    <Field label={role.label}>
      <Select
        label={role.label}
        placeholder="Choose a column"
        options={role.min === 0 ? withNone(options, 'None') : options}
        value={selected === undefined ? NONE : COLUMN_KEY_PREFIX + selected}
        onChange={choose}
      />
    </Field>
  );
}
