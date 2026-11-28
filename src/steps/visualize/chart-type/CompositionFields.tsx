import type { VizSpec } from '@opendata-ai/openchart-core';
import { type JSX, useState } from 'react';
import { useAuthoringDraft } from '../../../AuthoringDrafts';
import { type CompositionRoles, compose, encodingFields, encodingRows } from '../../../composition';
import type { SupportedSpec } from '../../../Preview';
import { Button, Field, Select } from '../../../ui';
import { fieldOptions, fromOption, toOption, withNone } from '../../field-options';
import { compositionOf, defaultRoles } from './gallery';

/**
 * Lane b. The fields block at the top of Chart type. Ports the role selects of
 * ChartControls.tsx:59-105.
 *
 * Contract:
 * - The roles draft is `useAuthoringDraft<CompositionRoles>('composition.roles',
 *   defaultRoles(spec))`, shared with {@link Gallery}; the old
 *   'composition.kind' draft is gone.
 * - Always four Selects, "Horizontal field", "Vertical field", "Series field
 *   (optional)" and "Interval endpoint", over `withNone(fieldOptions(...), 'None')`.
 * - Button "Apply composition" (secondary) calls
 *   `compose(spec, compositionOf(spec), roles)` then `onChange`. A throw shows
 *   `role="alert"` and leaves the chart unchanged. With no current composition
 *   (a map) it is disabled, with the help "Choose a chart type below".
 */

/** Props for {@link CompositionFields}. */
export interface CompositionFieldsProps {
  /** The current document's visualization. */
  spec: SupportedSpec;
  /** Commits the re-composed visualization. */
  onChange(spec: VizSpec): void;
}

const ROLE_FIELDS: readonly (readonly [keyof CompositionRoles, string])[] = [
  ['x', 'Horizontal field'],
  ['y', 'Vertical field'],
  ['series', 'Series field (optional)'],
  ['end', 'Interval endpoint'],
];

/** The composition's field roles and "Apply composition". */
export function CompositionFields({ spec, onChange }: CompositionFieldsProps): JSX.Element {
  const [roles, setRoles] = useAuthoringDraft<CompositionRoles>(
    'composition.roles',
    defaultRoles(spec),
  );
  const [error, setError] = useState('');
  const kind = compositionOf(spec);
  const options = withNone(
    fieldOptions(encodingRows(spec), spec.fields, encodingFields(spec)),
    'None',
  );

  const apply = () => {
    if (!kind) return;
    try {
      onChange(compose(spec, kind, roles));
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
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
        <Button isDisabled={!kind} onPress={apply}>
          Apply composition
        </Button>
        {!kind && <p className="type-caption text-muted">Choose a chart type below</p>}
        {error && (
          <p role="alert" className="type-caption text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
