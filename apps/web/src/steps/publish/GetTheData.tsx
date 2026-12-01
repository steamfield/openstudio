import { shippedData } from '@openstudio/core/shipped-data';
import { useId } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Checkbox, Switch } from '../../ui';

/** Controls the columns readers can download from the embed. */
export function GetTheData() {
  const { state, apply } = useEditor();
  const project = state.history.present;
  const { columns: shipped, offerableColumns: columns } = shippedData(project);
  const selected = project.published?.getTheData;
  const checked = columns.filter((column) => selected?.includes(column));
  const emptyId = useId();
  const lastId = useId();

  return (
    <div className="grid gap-2">
      <Switch
        label="Get the data"
        value={selected !== undefined}
        isDisabled={selected === undefined && shipped.length === 0}
        aria-describedby={selected === undefined && shipped.length === 0 ? emptyId : undefined}
        onChange={(value) =>
          value
            ? apply({ name: 'published.setGetTheData', input: { columns: shipped } })
            : apply({ name: 'published.turnOffGetTheData', input: {} })
        }
      />
      {selected === undefined && shipped.length === 0 && (
        <p id={emptyId} className="type-caption text-muted">
          Choose fields for the chart in Visualize, or import a project that publishes columns.
        </p>
      )}
      {selected !== undefined && (
        <>
          <fieldset
            aria-label="Columns readers can download"
            aria-describedby={checked.length === 1 ? lastId : undefined}
            className="flex min-w-0 flex-col gap-1 pl-7"
          >
            {columns.map((column) => (
              <Checkbox
                key={column}
                label={column}
                value={checked.includes(column)}
                isDisabled={checked.length === 1 && checked[0] === column}
                onChange={(value) =>
                  apply({
                    name: 'published.setGetTheData',
                    input: {
                      columns: columns.filter((name) =>
                        name === column ? value : checked.includes(name),
                      ),
                    },
                  })
                }
              />
            ))}
            {checked.length === 1 && (
              <p id={lastId} className="type-caption text-muted">
                Choose at least one column, or turn off Get the data.
              </p>
            )}
          </fieldset>
          <p className="type-caption text-muted">
            Readers get these columns as a CSV file from a link under the chart.
          </p>
        </>
      )}
    </div>
  );
}
