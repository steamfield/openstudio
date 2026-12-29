import { chartProject } from '@openstudio/core/test/generate/charts';
import { chartPath } from '@openstudio/library/chart-link';
import { recordFor } from '@openstudio/library/chart-record';
import { describe, expect, it } from 'vitest';
import {
  ADMIN_TAB_LABELS,
  ADMIN_TABS,
  type AppRoute,
  chartHash,
  DEFAULT_ROUTE,
  type EditorRoute,
  formatAppRoute,
  formatRoute,
  nextRoute,
  parseAppRoute,
  previousRoute,
  ROUTE_ORDER,
  STEP_LABELS,
  STEPS,
  stepFooter,
  stepRoute,
  TAB_LABELS,
  themesHash,
  VISUALIZE_TABS,
} from './routes';

const routes: [string, AppRoute][] = [
  ['#/', { name: 'library' }],
  ['#/mine', { name: 'library', place: 'mine' }],
  ['#/trash', { name: 'library', place: 'trash' }],
  ['#/examples', { name: 'library', place: 'examples' }],
  ['#/project/texas', { name: 'library', place: { projectId: 'texas' } }],
  ['#/new?project=texas', { name: 'new', projectId: 'texas' }],
  [
    '#/new/find?q=tax%20rates&project=texas',
    { name: 'new', view: 'find', q: 'tax rates', projectId: 'texas' },
  ],
  ['#/new', { name: 'new' }],
  ['#/new/find', { name: 'new', view: 'find' }],
  ['#/new/find?chart=rent-1', { name: 'new', view: 'find', chartId: 'rent-1' }],
  ['#/new/find?q=rent', { name: 'new', view: 'find', q: 'rent' }],
  [
    '#/new/find?q=rent%20%26%20wages%20%23%3F%20%E5%B9%B4',
    { name: 'new', view: 'find', q: 'rent & wages #? 年' },
  ],
  ['#/specimen', { name: 'specimen' }],
  ['#/open', { name: 'open', parameters: '' }],
  ['#/open?openchart=10&spec=a+b/c=', { name: 'open', parameters: 'openchart=10&spec=a+b/c=' }],
  [
    '#/open?json=%7B%22a%22:1}&project=texas?#/',
    { name: 'open', parameters: 'json=%7B%22a%22:1}&project=texas?#/' },
  ],
  ['#/admin/members', { name: 'admin', tab: 'members' }],
  ['#/admin/published', { name: 'admin', tab: 'published' }],
  ['#/admin/sign-in', { name: 'admin', tab: 'sign-in' }],
  ['#/admin/assistant', { name: 'admin', tab: 'assistant' }],
  ['#/admin/system', { name: 'admin', tab: 'system' }],
  ['#/data', { name: 'legacy', route: { name: 'data' } }],
  ['#/publish', { name: 'legacy', route: { name: 'publish' } }],
  ['#/chart/annual-01/data', { name: 'chart', id: 'annual-01', route: { name: 'data' } }],
  ['#/chart/A/publish', { name: 'chart', id: 'A', route: { name: 'publish' } }],
  ...VISUALIZE_TABS.flatMap((tab): [string, AppRoute][] => [
    [`#/visualize/${tab}`, { name: 'legacy', route: { name: 'visualize', tab } }],
    [`#/chart/A/visualize/${tab}`, { name: 'chart', id: 'A', route: { name: 'visualize', tab } }],
  ]),
];

describe('routes', () => {
  it.each(routes)('%s round-trips', (hash, route) => {
    expect(parseAppRoute(hash)).toEqual(route);
    expect(formatAppRoute(route)).toBe(hash);
  });

  it.each([
    ['#/admin', { name: 'admin', tab: 'members' }],
    ['#/admin/unknown', { name: 'library' }],
    ['#/admin/', { name: 'library' }],
    ['#/admin/members/extra', { name: 'library' }],
    ['#/admin/members?other=1', { name: 'library' }],
    ['#/new/find?q=', { name: 'new', view: 'find' }],
    ['#/new/find?q=%20%20', { name: 'new', view: 'find' }],
    ['#/new/find?q=%20rent%20', { name: 'new', view: 'find', q: 'rent' }],
    [`#/new/find?q=${'a'.repeat(2000)}`, { name: 'new', view: 'find' }],
    ['#/new/find?q=%E0%A4%A', { name: 'new', view: 'find', q: '%E0%A4%A' }],
    ['#/new/find?q=a?b', { name: 'new', view: 'find', q: 'a?b' }],
    ['#/new/find?q=c++', { name: 'new', view: 'find', q: 'c++' }],
    ['#/project/', { name: 'library' }],
    ['#/project/bad%2Fpath', { name: 'library' }],
    ['#/new?project=bad%2Fpath', { name: 'library' }],
    ['#/new/other', { name: 'library' }],
    ['#/open?', { name: 'open', parameters: '' }],
    ['#/open/chart', { name: 'library' }],
    ['#/opened?spec=a', { name: 'library' }],
    ['#/new/find/more', { name: 'library' }],
    ['#/new?q=rent', { name: 'library' }],
  ])('parses find-data route %s', (hash, expected) => {
    expect(parseAppRoute(hash)).toEqual(expected);
  });

  it('keeps only a valid draft id in a find link and never falls back to creation', () => {
    const draft = { name: 'new', view: 'find', chartId: 'rent-1' } as const;
    expect(parseAppRoute('#/new/find?chart=rent%2D1&q=private&project=x')).toEqual(draft);
    expect(formatAppRoute({ ...draft, q: 'private', projectId: 'x' })).toBe(
      '#/new/find?chart=rent-1',
    );
    expect(formatAppRoute({ ...draft, chartId: 'a&b' })).toBe('#/new/find?chart=a%26b');
    for (const id of ['', 'a%26b', 'a%2Fb', 'a&chart=b'])
      expect(parseAppRoute(`#/new/find?chart=${id}`)).toEqual({ name: 'library' });
  });

  it('writes a find-data search without blank or padded text', () => {
    expect(formatAppRoute({ name: 'new', view: 'find', q: '  ' })).toBe('#/new/find');
    expect(formatAppRoute({ name: 'new', view: 'find', q: ' rent ' })).toBe('#/new/find?q=rent');
  });

  it.each([
    ['#/themes', { name: 'themes' }],
    ['#/themes/herald', { name: 'themes', id: 'herald' }],
    [
      '#/themes/herald?back=%23%2Fchart%2Fsample%2Fdata',
      { name: 'themes', id: 'herald', back: '#/chart/sample/data' },
    ],
    ['#/themes/herald?back=%23%2Fnew', { name: 'themes', id: 'herald' }],
    ['#/themes/Herald', { name: 'themes' }],
    ['#/themes/..', { name: 'themes' }],
    ['#/themes/herald?back=https%3A%2F%2Fexample.com', { name: 'themes', id: 'herald' }],
    [
      '#/themes/herald?back=%23%2Fchart%2Fsample%2Fvisualize%2Flayout',
      { name: 'themes', id: 'herald', back: '#/chart/sample/visualize/layout' },
    ],
    ['#/themes/herald%2Fsport', { name: 'themes' }],
  ])('parses theme route %s', (hash, expected) => {
    expect(parseAppRoute(hash)).toEqual(expected);
    expect(parseAppRoute(formatAppRoute(parseAppRoute(hash)))).toEqual(expected);
  });

  it('round trips theme hashes with and without a return chart', () => {
    for (const [id, back, expected] of [
      [undefined, undefined, { name: 'themes' }],
      ['herald', undefined, { name: 'themes', id: 'herald' }],
      [
        'herald',
        '#/chart/sample/data',
        { name: 'themes', id: 'herald', back: '#/chart/sample/data' },
      ],
    ] as const) {
      const hash = themesHash(id, back);
      expect(parseAppRoute(hash)).toEqual(expected);
      expect(parseAppRoute(formatAppRoute(parseAppRoute(hash)))).toEqual(expected);
      expect(formatAppRoute(parseAppRoute(hash))).toBe(hash);
    }
  });

  it('round trips a generated chart id through routes', () => {
    const meta = recordFor(chartProject('line', { rows: 4, series: 1, refine: 0 }), null, 100);
    expect(parseAppRoute(chartHash(meta.id, DEFAULT_ROUTE))).toMatchObject({
      name: 'chart',
      id: meta.id,
    });
  });

  it('links to Visualize, Refine when first opening a chart', () => {
    expect(chartHash('annual-01', DEFAULT_ROUTE)).toBe('#/chart/annual-01/visualize/refine');
  });

  it('opens the MCP Editor link on the named chart in Refine', () => {
    expect(parseAppRoute(chartPath('map-1'))).toEqual({
      name: 'chart',
      id: 'map-1',
      route: { name: 'visualize', tab: 'refine' },
    });
  });

  it('accepts chart ids up to 64 characters', () => {
    const id = 'x'.repeat(64);
    expect(parseAppRoute(`#/chart/${id}/data`)).toEqual({
      name: 'chart',
      id,
      route: { name: 'data' },
    });
  });

  it.each([
    '',
    '#',
    '#/library',
    '#specimen',
    '#/data/',
    '#/visualize/refine/',
    '#/data?step=1',
    '#/vis%E0%A4%A',
    '#/visualize/review',
    '#/data/refine',
    '#/visualize',
    '#/Data',
    '/data',
    '#/chart//data',
    '#/chart/bad_id/data',
    '#/chart/bad%2Fid/data',
    '#/chart/id/data/extra',
    '#/chart/id/visualize',
    `#/chart/${'x'.repeat(65)}/data`,
  ])('opens the library for "%s"', (hash) => {
    expect(parseAppRoute(hash)).toEqual({ name: 'library' });
  });

  it('names the admin tabs in display order', () => {
    expect(ADMIN_TABS.map((tab) => ADMIN_TAB_LABELS[tab])).toEqual([
      'Members',
      'Published',
      'Sign-in',
      'Assistant',
      'System',
    ]);
  });

  it('opens Visualize on the last tab and the other steps without one', () => {
    expect(stepRoute('visualize', 'layout')).toEqual({ name: 'visualize', tab: 'layout' });
    expect(stepRoute('visualize', 'chart-type')).toEqual({ name: 'visualize', tab: 'chart-type' });
    expect(stepRoute('data', 'layout')).toEqual({ name: 'data' });
    expect(stepRoute('publish', 'annotate')).toEqual({ name: 'publish' });
  });

  it('names the steps and tabs in display order', () => {
    expect(STEPS.map((step) => STEP_LABELS[step])).toEqual(['Data', 'Visualize', 'Publish']);
    expect(VISUALIZE_TABS.map((tab) => TAB_LABELS[tab])).toEqual([
      'Chart type',
      'Refine',
      'Annotate',
      'Layout',
    ]);
  });

  it('links every step to a route that parses back to it', () => {
    for (const step of STEPS) {
      const route = stepRoute(step, 'annotate');
      expect(parseAppRoute(chartHash('sample', route))).toEqual({
        name: 'chart',
        id: 'sample',
        route,
      });
    }
  });

  it('orders the routes Data, the four Visualize tabs, then Publish', () => {
    expect(ROUTE_ORDER.map(formatRoute)).toEqual([
      '#/data',
      '#/visualize/chart-type',
      '#/visualize/refine',
      '#/visualize/annotate',
      '#/visualize/layout',
      '#/publish',
    ]);
  });

  it('steps forward and back through the order, with nothing past either end', () => {
    expect(nextRoute({ name: 'data' })).toEqual({ name: 'visualize', tab: 'chart-type' });
    expect(nextRoute({ name: 'visualize', tab: 'layout' })).toEqual({ name: 'publish' });
    expect(nextRoute({ name: 'publish' })).toBeNull();
    expect(previousRoute({ name: 'visualize', tab: 'chart-type' })).toEqual({ name: 'data' });
    expect(previousRoute({ name: 'publish' })).toEqual({ name: 'visualize', tab: 'layout' });
    expect(previousRoute({ name: 'data' })).toBeNull();
  });

  it('offers Back and the next route in the step footer', () => {
    const refine: EditorRoute = { name: 'visualize', tab: 'refine' };
    expect(stepFooter(refine, true)).toEqual({
      back: { name: 'visualize', tab: 'chart-type' },
      proceed: { name: 'visualize', tab: 'annotate' },
    });
    expect(stepFooter({ name: 'publish' }, true)).toEqual({
      back: null,
      proceed: null,
    });
  });

  it('only lets Data proceed while the document has no data', () => {
    expect(stepFooter({ name: 'data' }, false)).toEqual({
      back: null,
      proceed: { name: 'visualize', tab: 'chart-type' },
    });
    expect(stepFooter({ name: 'visualize', tab: 'refine' }, false).proceed).toBeNull();
  });
  it('suppresses Proceed only on the waiting Data step', () => {
    expect(stepFooter({ name: 'data' }, false, true)).toEqual({ back: null, proceed: null });
    expect(stepFooter({ name: 'data' }, true, false)).toEqual({
      back: null,
      proceed: { name: 'visualize', tab: 'chart-type' },
    });
    expect(stepFooter({ name: 'data' }, false, false)).toEqual({
      back: null,
      proceed: { name: 'visualize', tab: 'chart-type' },
    });
    expect(stepFooter({ name: 'visualize', tab: 'refine' }, false, true)).toEqual({
      back: { name: 'visualize', tab: 'chart-type' },
      proceed: null,
    });
    expect(stepFooter({ name: 'visualize', tab: 'refine' }, true, true)).toEqual({
      back: { name: 'visualize', tab: 'chart-type' },
      proceed: { name: 'visualize', tab: 'annotate' },
    });
    expect(stepFooter({ name: 'publish' }, false, true)).toEqual({
      back: null,
      proceed: null,
    });
    expect(stepFooter({ name: 'publish' }, true, false)).toEqual({
      back: null,
      proceed: null,
    });
  });
});
