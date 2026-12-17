/** The attendance chart a reporter marked up before trying a vertical layout. */
import { applyOperations } from '../../src/operations/apply';
import { pastedProject } from './projects';
import { dataTable } from './tables-custom';

/** Central leads Valley by 2,000 visits. Lake is first in the source. */
export function branchBar() {
  const source = pastedProject(
    dataTable([
      { Branch: 'Lake', Visits: 3200 },
      { Branch: 'Central', Visits: 8700 },
      { Branch: 'Hill', Visits: 4200 },
      { Branch: 'Valley', Visits: 6700 },
      { Branch: 'West', Visits: 3500 },
    ]),
  );
  const result = applyOperations(source, [{ name: 'chartType.choose', input: { type: 'bar' } }], {
    now: () => 0,
    newId: () => 'unused',
  });
  if (!result.ok) throw Error(result.message);
  return result.project;
}

/** The same chart sorted by attendance, with a highlight and note on Central. */
export function branchVisits() {
  const result = applyOperations(
    branchBar(),
    [
      { name: 'sorting.setOrder', input: { axis: 'y', by: 'value', descending: true } },
      { name: 'colors.setHighlight', input: { values: ['Central'] } },
      {
        name: 'annotation.add',
        input: {
          draft: {
            kind: 'text',
            axis: 'x',
            x: '8700',
            y: 'Central',
            text: '2,000 ahead of Valley',
          },
        },
      },
    ],
    { now: () => 0, newId: () => 'lead' },
  );
  if (!result.ok) throw Error(result.message);
  return result.project;
}
