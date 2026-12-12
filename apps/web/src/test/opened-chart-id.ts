import { parseProject } from '@openstudio/core/project';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';

/** The id of the chart the hash route currently opens; throws when no chart is open. */
export function openedChartId(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return route.id;
}

/** Reads the current chart back from the active store. */
export async function savedProject() {
  const id = openedChartId();
  const { store } = await openStore();
  const record = await store.get(id);
  if (!record) throw new Error('Expected a saved chart.');
  return parseProject(record.body);
}

/** The relative file path in the current local folder. */
export function chartFile() {
  return `charts/${openedChartId()}.studio.json`;
}
