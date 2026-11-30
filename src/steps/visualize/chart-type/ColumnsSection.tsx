/** The current chart type's column assignments. */
import { deriveChartType } from '../../../core/chart-type';
import { profileColumns, readAssignment } from '../../../core/chart-types/assign';
import { chartTypeDef } from '../../../core/chart-types/registry';
import type { ColumnAssignment, ColumnProfile, RoleDef } from '../../../core/chart-types/types';
import { encodingRows } from '../../../core/composition';
import { columnInputSpec } from '../../../core/operations/columns';
import type { TypedOperationCall } from '../../../core/operations/registry';
import { chartOf, type SupportedSpec } from '../../../core/spec-kind';
import type { EditorCommands } from '../../../editor/commands/commands';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Select, Switch } from '../../../ui';
import { fieldOptions, NONE, withNone } from '../../field-options';
import type { useCommitFailure } from './useCommitFailure';
import { roleColumns, ValuesPicker } from './ValuesPicker';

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
 * @throws {Error} When preceding recipe steps cannot prepare their rows.
 */
export function ColumnsSection({ spec, commands, commit }: ColumnsSectionProps) {
  const { state } = useEditor();
  const project = state.history.present;
  const def = chartTypeDef(deriveChartType(spec));
  if (!def?.roles.length) return null;
  const assignment = readAssignment(spec, project.recipe);
  const profile = profileColumns(columnInputSpec(project));
  const props = { spec, commands, commit };
  return (
    <div className="grid gap-2 border-b border-line p-3">
      {def.roles.map((role) =>
        role.id === 'values' ? (
          <ValuesPicker key={role.id} recipe={project.recipe} {...props} />
        ) : (
          <ColumnPicker
            key={role.id}
            role={role}
            profile={profile}
            assignment={assignment}
            {...props}
          />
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
  profile: ColumnProfile;
  assignment: ColumnAssignment;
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
