/** The current chart type's column assignments. */
import { deriveChartType } from '@openstudio/core/chart-type';
import { chartTypeDef } from '@openstudio/core/chart-types/registry';
import type { ColumnAssignment, ColumnProfile, RoleDef } from '@openstudio/core/chart-types/types';
import { encodingFields, encodingRows } from '@openstudio/core/composition';
import { fieldType } from '@openstudio/core/document';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import { chartOf, type SupportedSpec } from '@openstudio/core/spec-kind';
import { useState } from 'react';
import type { EditorCommands } from '../../../editor/commands/commands';
import { Field, Section, SectionMarkContext, Select, Switch } from '../../../ui';
import { fieldOptions, fromOption, NONE, toOption, withNone } from '../../field-options';
import { useChangeMark } from '../useChangeMark';
import { CommitAlert } from './CommitAlert';
import { roleColumns } from './columns';
import type { useTypeChange } from './TypeChange';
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
  propose: ReturnType<typeof useTypeChange>['propose'];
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
  propose,
}: ColumnsSectionProps) {
  const { section, mark } = useChangeMark();
  const def = chartTypeDef(deriveChartType(spec));
  if (!def?.roles.length) return null;
  const props = { spec, profile, assignment, commands, commit, propose };
  return (
    <div className="grid gap-2 border-b border-line p-3">
      {def.roles.map((role) =>
        role.id === 'values' ? (
          <ValuesPicker key={role.id} {...props} />
        ) : (
          <ColumnPicker key={role.id} role={role} {...props} />
        ),
      )}
      {!commit.failure?.tile && <CommitAlert commit={commit} />}
      {def.smallMultiples && (
        <SectionMarkContext.Provider value={section === 'small-multiples' ? mark : null}>
          <Section title="Small multiples">
            <SmallMultiplesSwitch {...props} />
            {chartOf(spec)?.encoding.facet && <SmallMultiplesPicker {...props} />}
          </Section>
        </SectionMarkContext.Provider>
      )}
    </div>
  );
}

function SmallMultiplesSwitch({ spec, commands }: ColumnsSectionProps) {
  const [refused, setRefused] = useState<{ spec: SupportedSpec; message: string } | null>(null);
  if (refused && refused.spec !== spec) setRefused(null);
  return (
    <Field label="Small multiples" hideLabel error={refused?.message}>
      <Switch
        label="Small multiples"
        value={Boolean(chartOf(spec)?.encoding.facet)}
        onChange={(on) => {
          const call = {
            name: 'columns.setSmallMultiples',
            input: { on },
          } satisfies TypedOperationCall;
          const outcome = commands.applyInDialog(call);
          setRefused(outcome.ok ? null : { spec, message: outcome.message });
        }}
      />
    </Field>
  );
}

function SmallMultiplesPicker({ spec, commands, commit }: ColumnsSectionProps) {
  const rows = encodingRows(spec);
  const fields = encodingFields(spec).filter(
    (field) => fieldType(rows, field, spec.fields) === 'text',
  );
  const options = fieldOptions(rows, spec.fields, fields);
  const field = chartOf(spec)?.encoding.facet?.field;
  return (
    <Field label="Panels by" help="Draw a separate panel for each value in this column.">
      <Select
        label="Panels by"
        options={withNone(options, 'None')}
        value={toOption(field)}
        onChange={(value) =>
          commit.attempt(() =>
            commands.applyInDialog({
              name: 'mark.setSmallMultiples',
              input: { field: fromOption(value) ?? '' },
            }),
          )
        }
      />
    </Field>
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
  // Several Values already supply the series. A separate Group by would be refused.
  if (role.id === 'groupBy' && (assignment.values?.length ?? 0) > 1) return null;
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
