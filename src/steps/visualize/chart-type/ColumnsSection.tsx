/** The current chart type's column assignments. */
import { deriveChartType } from '../../../core/chart-type';
import { profileColumns, readAssignment } from '../../../core/chart-types/assign';
import { chartTypeDef } from '../../../core/chart-types/registry';
import type { ColumnAssignment, ColumnProfile, RoleDef } from '../../../core/chart-types/types';
import { encodingRows } from '../../../core/composition';
import type { SupportedSpec } from '../../../core/spec-kind';
import type { EditorCommands } from '../../../editor/commands/commands';
import { Field, Select } from '../../../ui';
import { fieldOptions, NONE, withNone } from '../../field-options';
import type { useCommitFailure } from './useCommitFailure';

const COLUMN_KEY_PREFIX = 'column:';

/**
 * The spec, operation commands and shared refusal state supplied by the tab.
 * @throws Never.
 */
export interface ColumnsSectionProps {
  spec: SupportedSpec;
  commands: EditorCommands;
  commit: ReturnType<typeof useCommitFailure>;
}

/**
 * Shows the current type's roles and commits each column choice immediately.
 * @throws Never.
 */
export function ColumnsSection({ spec, commands, commit }: ColumnsSectionProps) {
  const def = chartTypeDef(deriveChartType(spec));
  if (!def?.roles.length) return null;
  const assignment = readAssignment(spec);
  const profile = profileColumns(spec);
  return (
    <div className="grid gap-2 border-b border-line p-3">
      {def.roles.map((role) => {
        const fields = roleColumns(role, profile, assignment);
        const options = fieldOptions(encodingRows(spec), spec.fields, fields).map((option) => ({
          ...option,
          value: COLUMN_KEY_PREFIX + option.value,
        }));
        const selected = assignment[role.id]?.[0];
        return (
          <ColumnPicker
            key={role.id}
            role={role}
            options={role.min === 0 ? withNone(options, 'None') : options}
            value={selected === undefined ? NONE : COLUMN_KEY_PREFIX + selected}
            onChange={(value) => {
              commit.attempt(() =>
                commands.applyInDialog({
                  name: 'columns.set',
                  input: {
                    role: role.id,
                    columns: value === NONE ? [] : [value.slice(COLUMN_KEY_PREFIX.length)],
                  },
                }),
              );
            }}
          />
        );
      })}
    </div>
  );
}

/** Labels a single-choice role picker and attaches the Values help to its trigger. */
function ColumnPicker({
  role,
  ...picker
}: {
  role: RoleDef;
  options: ReturnType<typeof fieldOptions>;
  value: string;
  onChange(value: string): void;
}) {
  return (
    <Field
      label={role.label}
      help={
        role.label === 'Values' ? 'Choose several columns to draw one series for each.' : undefined
      }
    >
      <Select label={role.label} placeholder="Choose a column" {...picker} />
    </Field>
  );
}

/** Numeric roles exclude occupied columns; category choices reach the operation's refusals. */
function roleColumns(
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
