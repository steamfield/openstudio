/** Parses and formats app destinations and editor steps. */
import { isChartId } from '@openstudio/library/chart-id';
import { chartPath } from '@openstudio/library/chart-link';

/** The four tabs of the Visualize step, in the order the inspector shows them. */
export const VISUALIZE_TABS = ['chart-type', 'refine', 'annotate', 'layout'] as const;

/** A tab of the Visualize step. */
export type VisualizeTab = (typeof VISUALIZE_TABS)[number];

/** The admin destinations in display order. */
export const ADMIN_TABS = ['members', 'published', 'sign-in', 'assistant', 'system'] as const;

/** A destination in the admin area. */
export type AdminTab = (typeof ADMIN_TABS)[number];

/** The visible name of each admin destination. */
export const ADMIN_TAB_LABELS = {
  members: 'Members',
  published: 'Published',
  'sign-in': 'Sign-in',
  assistant: 'Assistant',
  system: 'System',
} as const satisfies Record<AdminTab, string>;

/** The step and optional tab within a chart. */
export type EditorRoute =
  { name: 'data' } | { name: 'visualize'; tab: VisualizeTab } | { name: 'publish' };

/** The library, an app screen, or a chart at a particular editor step. */
export type AppRoute =
  | { name: 'library'; place?: 'mine' | 'trash' | 'examples' | { projectId: string } }
  | { name: 'new'; view?: 'find'; q?: string; projectId?: string; chartId?: string }
  /** A chart in a link; `parameters` is everything after `#/open?`, undecoded. */
  | { name: 'open'; parameters: string }
  | { name: 'specimen' }
  | { name: 'admin'; tab: AdminTab }
  | { name: 'themes'; id?: string; back?: string }
  | { name: 'chart'; id: string; route: EditorRoute }
  | { name: 'legacy'; route: EditorRoute };

/** The first step and tab shown when opening a chart from the library. */
export const DEFAULT_ROUTE: EditorRoute = { name: 'visualize', tab: 'refine' };

function editorRoute(segments: string[]): EditorRoute | null {
  const [name, tab] = segments;
  if (segments.length === 1 && (name === 'data' || name === 'publish')) return { name };
  if (segments.length === 2 && name === 'visualize' && isVisualizeTab(tab)) return { name, tab };
  return null;
}

function isVisualizeTab(value: string): value is VisualizeTab {
  return (VISUALIZE_TABS as readonly string[]).includes(value);
}

/** The longest public-data search a link carries; longer ones open the search page empty. */
export const FIND_QUERY_LIMIT = 500;

function findQuery(query: string | undefined): string | undefined {
  const raw = (query ?? '')
    .split('&')
    .find((part) => part.split('=', 1)[0] === 'q')
    ?.slice(2);
  let q = raw;
  try {
    if (raw !== undefined) q = decodeURIComponent(raw);
  } catch {
    // A hand-typed malformed escape stays readable as the original text.
  }
  q = q?.trim();
  return q && q.length <= FIND_QUERY_LIMIT ? q : undefined;
}

/** Parses a chart, app screen or legacy link. Unknown and malformed hashes open the library. */
export function parseAppRoute(hash: string): AppRoute {
  if (!hash.startsWith('#/')) return { name: 'library' };
  // First, because URLSearchParams would parse the whole chart and turn its `+` into spaces.
  if (hash === '#/open') return { name: 'open', parameters: '' };
  if (hash.startsWith('#/open?')) return { name: 'open', parameters: hash.slice('#/open?'.length) };
  const separator = hash.indexOf('?');
  const path = separator < 0 ? hash : hash.slice(0, separator);
  const query = separator < 0 ? undefined : hash.slice(separator + 1);
  const params = new URLSearchParams(query);
  const project = params.get('project') ?? undefined;
  const filing = isChartId(project) ? { projectId: project } : {};
  if (path === '#/new' && filing.projectId) return { name: 'new', ...filing };
  if (path === '#/new/find') {
    const charts = params.getAll('chart');
    if (charts.length)
      return charts.length === 1 && isChartId(charts[0])
        ? { name: 'new', view: 'find', chartId: charts[0] }
        : { name: 'library' };
    const q = findQuery(query);
    return { name: 'new', view: 'find', ...(q ? { q } : {}), ...filing };
  }
  if (path === '#/themes' || path.startsWith('#/themes/')) {
    const parts = path.slice(2).split('/');
    let id: string | undefined;
    try {
      const candidate = parts.length === 2 ? decodeURIComponent(parts[1]) : '';
      if (/^[a-z0-9-]+$/.test(candidate)) id = candidate;
    } catch {
      // An invalid id opens the theme list.
    }
    const back = new URLSearchParams(query).get('back');
    return {
      name: 'themes',
      ...(id ? { id } : {}),
      ...(back?.startsWith('#/chart/') && parseAppRoute(back).name === 'chart' ? { back } : {}),
    };
  }
  let segments: string[];
  try {
    segments = hash.slice(2).split('/').map(decodeURIComponent);
  } catch {
    return { name: 'library' };
  }
  const [name, id, ...step] = segments;
  if (name === 'project' && isChartId(id) && !step.length)
    return { name: 'library', place: { projectId: id } };
  if (segments.length === 1 && (name === 'trash' || name === 'examples' || name === 'mine'))
    return { name: 'library', place: name };
  if (name === 'admin') {
    if (segments.length === 1) return { name, tab: 'members' };
    const tab = ADMIN_TABS.find((tab) => tab === id);
    return segments.length === 2 && tab ? { name, tab } : { name: 'library' };
  }
  if (segments.length === 1 && (name === 'new' || name === 'specimen')) return { name };
  if (name === 'chart' && isChartId(id)) {
    const route = step.length === 0 ? DEFAULT_ROUTE : editorRoute(step);
    if (route) return { name: 'chart', id, route };
  }
  const route = editorRoute(segments);
  return route ? { name: 'legacy', route } : { name: 'library' };
}

/** Writes a step as a legacy hash. */
export function formatRoute(route: EditorRoute): string {
  return route.name === 'visualize' ? `#/visualize/${route.tab}` : `#/${route.name}`;
}

/** Writes a chart id and an editor step as a chart hash. */
export function chartHash(id: string, route: EditorRoute): string {
  return `${chartPath(id)}${formatRoute(route).slice(1)}`;
}

/** Writes a theme editor link and optional return chart. */
export function themesHash(id?: string, back?: string): string {
  return `#/themes${id ? `/${encodeURIComponent(id)}` : ''}${back ? `?back=${encodeURIComponent(back)}` : ''}`;
}

/** Writes an app route as a location hash. */
export function formatAppRoute(route: AppRoute): string {
  switch (route.name) {
    case 'library':
      if (!route.place) return '#/';
      return typeof route.place === 'string'
        ? `#/${route.place}`
        : `#/project/${encodeURIComponent(route.place.projectId)}`;
    case 'admin':
      return `#/admin/${route.tab}`;
    case 'legacy':
      return formatRoute(route.route);
    case 'chart':
      return chartHash(route.id, route.route);
    case 'open':
      return `#/open${route.parameters ? `?${route.parameters}` : ''}`;
    case 'themes':
      return themesHash(route.id, route.back);
    case 'new': {
      const find = route.view === 'find';
      if (find && route.chartId !== undefined)
        return `#/new/find?chart=${encodeURIComponent(route.chartId)}`;
      const params = [];
      if (find && route.q?.trim()) params.push(`q=${encodeURIComponent(route.q.trim())}`);
      if (route.projectId) params.push(`project=${encodeURIComponent(route.projectId)}`);
      return `#/new${find ? '/find' : ''}${params.length ? `?${params.join('&')}` : ''}`;
    }
    default:
      return `#/${route.name}`;
  }
}

/** A step of the editor, named as its route is. */
export type Step = EditorRoute['name'];

/** The editor's steps, in the order the top bar shows them. */
export const STEPS = ['data', 'visualize', 'publish'] as const satisfies readonly Step[];

/** The name each step's link shows in the top bar. */
export const STEP_LABELS = {
  data: 'Data',
  visualize: 'Visualize',
  publish: 'Publish',
} as const satisfies Record<Step, string>;

/** The name each Visualize tab shows in the inspector. */
export const TAB_LABELS = {
  'chart-type': 'Chart type',
  refine: 'Refine',
  annotate: 'Annotate',
  layout: 'Layout',
} as const satisfies Record<VisualizeTab, string>;

/** The route a step's link opens: Visualize reopens on `lastTab`, the other steps have no tab. */
export function stepRoute(step: Step, lastTab: VisualizeTab): EditorRoute {
  return step === 'visualize' ? { name: 'visualize', tab: lastTab } : { name: step };
}

/** The order "Proceed" walks: Data, the four Visualize tabs, then Publish. */
export const ROUTE_ORDER: readonly EditorRoute[] = [
  { name: 'data' },
  ...VISUALIZE_TABS.map((tab) => ({ name: 'visualize' as const, tab })),
  { name: 'publish' },
];

function routeIndex(route: EditorRoute): number {
  const hash = formatRoute(route);
  return ROUTE_ORDER.findIndex((candidate) => formatRoute(candidate) === hash);
}

/** The route after `route` in {@link ROUTE_ORDER}, or null on Publish. */
export function nextRoute(route: EditorRoute): EditorRoute | null {
  return ROUTE_ORDER[routeIndex(route) + 1] ?? null;
}

/** The route before `route` in {@link ROUTE_ORDER}, or null on Data. */
export function previousRoute(route: EditorRoute): EditorRoute | null {
  const index = routeIndex(route);
  return index > 0 ? ROUTE_ORDER[index - 1] : null;
}

/** Where the step footer's "Back" and "Proceed" lead; null hides the button. */
export interface StepFooterRoutes {
  /** The previous route, or null on Data. */
  back: EditorRoute | null;
  /** The next route; null on Publish, and everywhere but Data while there is no data. */
  proceed: EditorRoute | null;
}

/** Footer destinations: without data only Data can proceed, unless it is waiting for data. */
export function stepFooter(
  route: EditorRoute,
  hasData: boolean,
  waiting = false,
): StepFooterRoutes {
  const proceed = (route.name === 'data' ? !waiting : hasData) ? nextRoute(route) : null;
  return { back: route.name === 'publish' ? null : previousRoute(route), proceed };
}
