/** The composition roles shared by the field selectors and gallery. */
import type { JSX } from 'react';
import {
  type CompositionRoles,
  encodingFields,
  encodingRows,
  isComposition,
} from '../../../core/composition';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Field, Select } from '../../../ui';
import { fieldOptions, fromOption, toOption, withNone } from '../../field-options';
import { useCommitFailure } from './useCommitFailure';
import { useCompositionRoles } from './useCompositionRoles';

const ROLE_FIELDS: readonly (readonly [keyof CompositionRoles, string])[] = [
  ['x', 'Horizontal field'],
  ['y', 'Vertical field'],
  ['series', 'Series field (optional)'],
  ['end', 'Interval endpoint'],
];

/** The composition's field roles and "Apply composition". */
export function CompositionFields(): JSX.Element {
  const { spec, state, applyInDialog } = useEditor();
  const [roles, setRoles] = useCompositionRoles(spec);
  const { failure, attempt } = useCommitFailure(spec);
  const type = state.history.present.chartType;
  const canCompose = isComposition(type);
  const options = withNone(
    fieldOptions(encodingRows(spec), spec.fields, encodingFields(spec)),
    'None',
  );

  const apply = () => {
    if (canCompose)
      attempt(() => applyInDialog({ name: 'chartType.compose', input: { type, roles } }));
  };

  return (
    <div className="grid gap-2 border-b border-line p-3">
      {ROLE_FIELDS.map(([role, label]) => (
        <Field key={role} label={label}>
          <Select
            label={label}
            options={options}
            value={toOption(roles[role])}
            onChange={(value) => setRoles({ ...roles, [role]: fromOption(value) ?? '' })}
          />
        </Field>
      ))}
      <div className="grid justify-items-start gap-1">
        <Button isDisabled={!canCompose} onPress={apply}>
          Apply composition
        </Button>
        {!canCompose && <p className="type-caption text-muted">Choose a chart type below</p>}
        {failure && (
          <p key={failure.attempt} role="alert" className="type-caption text-danger">
            {failure.message}
          </p>
        )}
      </div>
    </div>
  );
}
