/** The current chart type's column assignments. */
import { deriveChartType } from '../../../core/chart-type';
import { readAssignment } from '../../../core/chart-types/assign';
import { chartTypeDef } from '../../../core/chart-types/registry';
import type { ColumnAssignment, ColumnProfile, RoleDef } from '../../../core/chart-types/types';
import { encodingRows } from '../../../core/composition';
import { chartOf, type SupportedSpec } from '../../../core/spec-kind';
import type { EditorCommands } from '../../../editor/commands/commands';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Select, Switch } from '../../../ui';
import { fieldOptions, NONE, withNone } from '../../field-options';
import type { useCommitFailure } from './useCommitFailure';
import { columnProfile, roleColumns, ValuesPicker } from './ValuesPicker';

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
 * @throws {ProjectFormatError} When the Data-owned recipe cannot run.
 * @throws {TypeError} When recipe cells cannot be converted or serialized.
 */
export function ColumnsSection({ spec, commands, commit }: ColumnsSectionProps) {
  const { state } = useEditor();
  const project = state.history.present;
  const def = chartTypeDef(deriveChartType(spec));
  if (!def?.roles.length) return null;
  const assignment = readAssignment(spec, project.recipe);
  const profile = columnProfile(project);
  return (
    <div className="grid gap-2 border-b border-line p-3">
      {def.roles.map((role) => {
        if (role.id === 'values')
          return (
            <ValuesPicker
              key={role.id}
              spec={spec}
              recipe={project.recipe}
              commands={commands}
              commit={commit}
            />
          );
        return (
          <ColumnPicker
            key={role.id}
            role={role}
            spec={spec}
            profile={profile}
            assignment={assignment}
            commands={commands}
            commit={commit}
          />
        );
      })}
      {def.smallMultiples && (
        <Switch
          label="Small multiples"
          value={Boolean(chartOf(spec)?.encoding.facet)}
          onChange={(on) =>
            commit.attempt(() =>
              commands.applyInDialog({ name: 'columns.setSmallMultiples', input: { on } }),
            )
          }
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
  const choose = (value: string) =>
    commit.attempt(() =>
      commands.applyInDialog({
        name: 'columns.set',
        input: {
          role: role.id,
          columns: value === NONE ? [] : [value.slice(COLUMN_KEY_PREFIX.length)],
        },
      }),
    );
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
