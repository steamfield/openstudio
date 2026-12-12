import { parseAppRoute } from '../app/routes';

/** The id of the chart the hash route currently opens; throws when no chart is open. */
export function openedChartId(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return route.id;
}
