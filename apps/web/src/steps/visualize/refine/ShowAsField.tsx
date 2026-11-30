/** "Show as": how the column's cells are drawn, with options its data cannot support disabled. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { formatRef } from '@openstudio/core/chart-ref';
import {
  type CellFit,
  type CellVisualization,
  cellVisualizationFit,
} from '@openstudio/core/table/cell-fit';
import type { JSX } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Select, type SelectOption } from '../../../ui';
import { CELL_VISUALIZATION_OPTIONS, cellVisualization } from './table-map-options';

/** Props for {@link ShowAsField}. */
export interface ShowAsFieldProps {
  /** The table that holds the column. */
  spec: TableSpec;
  /** The column's position in `spec.columns`. */
  index: number;
}

/** The option disabled with its hint as meta when the column's values do not fit it. */
function withFit(
  option: SelectOption<CellVisualization>,
  fit: CellFit,
): SelectOption<CellVisualization> {
  return fit.fits ? option : { ...option, isDisabled: true, meta: fit.hint };
}

/**
 * "Show as": how the column's cells are drawn, with options its data cannot support disabled.
 * A current option that no longer fits (the data changed) stays chosen, with its reason as the error.
 */
export function ShowAsField({ spec, index }: ShowAsFieldProps): JSX.Element {
  const { apply } = useEditor();
  const column = spec.columns[index];
  const fits = cellVisualizationFit(spec, index);
  const current = cellVisualization(column);
  const currentFit = fits[current];
  const options = CELL_VISUALIZATION_OPTIONS.map((option) => withFit(option, fits[option.value]));
  const ref = formatRef({ kind: 'column', field: column.key });

  return (
    <Field label="Show as" error={currentFit.fits ? undefined : currentFit.reason}>
      <Select
        label="Show as"
        options={options}
        value={current}
        onChange={(visualization) =>
          apply({
            name: 'tableColumn.setCellVisualization',
            input: { ref, columnIndex: index, visualization },
          })
        }
      />
    </Field>
  );
}
