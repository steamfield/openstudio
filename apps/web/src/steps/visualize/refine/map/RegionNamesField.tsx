/**
 * Refine's Region names select for a map on uploaded boundaries: which field kept from the file
 * names each region, changed with `map.setRegionNames` as one undo step that rematches the rows.
 * Only the fields the upload kept are offered, and one every shape shares is left out.
 */
import {
  isConstantField,
  shapeItems,
  storedRegionFields,
} from '@openstudio/core/geography/uploaded-shapes';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import type { JSX } from 'react';
import { Field, Select } from '../../../../ui';
import type { MapPress } from './match/use-map-press';

const CONTROL = 'region-names';

/** Props for {@link RegionNamesField}. */
export interface RegionNamesFieldProps {
  project: StudioProject;
  mapPress: MapPress;
}

/** The fields of the stored shapes that can name regions, and the one in use. */
function regionNameFields(project: StudioProject) {
  const geo = mapOf(project.spec)?.geo;
  if (!geo) return { fields: [], current: undefined };
  const items = shapeItems(geo.features, geo.objectKey);
  const current = geo.idField ?? 'id';
  const fields = storedRegionFields(items, current).filter(
    (field) => !isConstantField(items, field),
  );
  return { fields, current };
}

/** The Region names row. */
export function RegionNamesField({ project, mapPress }: RegionNamesFieldProps): JSX.Element {
  const { fields, current } = regionNameFields(project);
  return (
    <Field
      label="Region names"
      help="The field in the file that each row matches."
      error={mapPress.refusalFor(CONTROL)}
    >
      <Select
        label="Region names"
        options={fields.map((field) => ({ value: field, label: field }))}
        value={current ?? null}
        onChange={(field) => {
          if (field !== current)
            void mapPress.press(CONTROL, { name: 'map.setRegionNames', input: { field } });
        }}
      />
    </Field>
  );
}
