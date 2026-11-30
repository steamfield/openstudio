import { shippedData } from '@openstudio/core/shipped-data';
import { useEditor } from '../../editor/EditorProvider';
import { Checkbox, Switch } from '../../ui';

/** Controls the columns readers can download from the embed. */
export function GetTheData() {
  const { state, apply } = useEditor();
  const project = state.history.present;
  const columns = shippedData(project).columns;
  const selected = project.published?.getTheData;
  const checked = columns.filter((column) => selected?.includes(column));

  return (
    <div className="grid gap-2">
      <Switch
        label="Get the data"
        value={selected !== undefined}
        isDisabled={selected === undefined && columns.length === 0}
        onChange={(value) =>
          value
            ? apply({ name: 'published.setGetTheData', input: { columns } })
            : apply({ name: 'published.turnOffGetTheData', input: {} })
        }
      />
      {selected === undefined && columns.length === 0 && (
        <p className="type-caption text-muted">Publish a column to offer data to readers.</p>
      )}
      {selected !== undefined && (
        <>
          <fieldset aria-label="Columns readers can download" className="grid gap-1 pl-7">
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
          </fieldset>
          {checked.length === 1 && (
            <p className="type-caption text-muted">
              Choose at least one column, or turn off Get the data.
            </p>
          )}
          <p className="type-caption text-muted">
            Readers get these columns as a CSV file from a link under the chart.
          </p>
        </>
      )}
    </div>
  );
}
