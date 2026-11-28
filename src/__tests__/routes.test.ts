import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROUTE,
  formatRoute,
  parseRoute,
  type Route,
  VISUALIZE_TABS,
} from '../editor/routes';

const routes: Route[] = [
  { name: 'specimen' },
  { name: 'data' },
  ...VISUALIZE_TABS.map((tab) => ({ name: 'visualize' as const, tab })),
  { name: 'publish' },
];

describe('routes', () => {
  it.each(routes.map((route) => [formatRoute(route), route]))('%s round-trips', (hash, route) => {
    expect(parseRoute(hash)).toEqual(route);
    expect(formatRoute(parseRoute(hash))).toBe(hash);
  });

  it('writes the hashes the editor links to', () => {
    expect(formatRoute({ name: 'visualize', tab: 'refine' })).toBe('#/visualize/refine');
    expect(formatRoute({ name: 'data' })).toBe('#/data');
    expect(parseRoute('#/specimen')).toEqual({ name: 'specimen' });
  });

  it('opens on Visualize, Refine by default', () => {
    expect(DEFAULT_ROUTE).toEqual({ name: 'visualize', tab: 'refine' });
  });

  it.each([
    ['empty', ''],
    ['a bare hash', '#'],
    ['a bare slash', '#/'],
    ['an unknown step', '#/library'],
    ['specimen without a slash', '#specimen'],
    ['a trailing slash', '#/data/'],
    ['a trailing slash after a tab', '#/visualize/refine/'],
    ['a query string', '#/data?step=1'],
    ['an invalid percent sequence', '#/vis%E0%A4%A'],
    ['an unknown tab under a valid step', '#/visualize/review'],
    ['a tab under a step without tabs', '#/data/refine'],
    ['Visualize without a tab', '#/visualize'],
    ['a different case', '#/Data'],
    ['no hash sign', '/data'],
  ])('%s gives the default route', (_, hash) => {
    expect(parseRoute(hash)).toEqual(DEFAULT_ROUTE);
  });
});
