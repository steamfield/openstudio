import { newProject, serializeProject } from '@openstudio/core/project';
import { referencePatterns, revenueSpec } from '@openstudio/core/samples/patterns';
import { recordFor } from '@openstudio/library/chart-record';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { expect, it } from 'vitest';
import { chartHash, DEFAULT_ROUTE, parseAppRoute } from '../app/routes';
import { renameChart } from './library-actions';

it.each(referencePatterns)('generated $id chart ids round trip through routes', ({ spec }) => {
  const meta = recordFor(newProject(spec), null, 100);
  expect(parseAppRoute(chartHash(meta.id, DEFAULT_ROUTE))).toMatchObject({
    name: 'chart',
    id: meta.id,
  });
});

it('writes the project theme reference into chart metadata and clears stale references on rename', async () => {
  const project = newProject({ ...revenueSpec, theme: { fonts: { family: 'Georgia' } } });
  project.theme = { ref: { id: 'herald', name: 'Herald' } };
  const meta = recordFor(project, null, 100);
  expect(meta.themeId).toBe('herald');
  project.theme = {};
  const store = createMemoryStore();
  await store.put({ meta, body: serializeProject(project) });
  const renamed = await renameChart(store, meta.id, 'Renamed', 200);
  expect(renamed).toHaveProperty('themeId', undefined);
  expect((await store.get(meta.id))?.meta).toHaveProperty('themeId', undefined);
});
