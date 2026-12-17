import { expect, it } from 'vitest';
import { pointMap } from '../test/fixtures/publication-map';
import { newProject } from './project';
import { inspectPublication } from './publication';

it('publication counts the independent point table separately from the map rows', () => {
  const { embed } = inspectPublication(newProject(pointMap));
  if (embed instanceof Error) throw embed;
  expect({ table: embed.table, points: embed.points }).toEqual({
    table: { columns: ['id', 'rate'], rows: 1 },
    points: {
      columns: ['lon', 'lat', 'value', 'group', 'label', 'priority', 'info', 'year', 'secretId'],
      rows: 1,
    },
  });
});
