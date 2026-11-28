/**
 * The location hash as a route. Hashes look like `#/visualize/refine`, `#/data`,
 * `#/publish` and `#/specimen`. Parsing never throws: anything it does not
 * recognize, including an empty hash, resolves to {@link DEFAULT_ROUTE}.
 */

/** The four tabs of the Visualize step, in the order the inspector shows them. */
export const VISUALIZE_TABS = ['chart-type', 'refine', 'annotate', 'layout'] as const;

/** A tab of the Visualize step. */
export type VisualizeTab = (typeof VISUALIZE_TABS)[number];

/** A place in the app that the hash can name. */
export type Route =
  | { name: 'specimen' }
  | { name: 'data' }
  | { name: 'visualize'; tab: VisualizeTab }
  | { name: 'publish' };

/** Where the editor opens when the hash names nothing it knows: Visualize on Refine. */
export const DEFAULT_ROUTE: Route = { name: 'visualize', tab: 'refine' };

function isVisualizeTab(value: string): value is VisualizeTab {
  return (VISUALIZE_TABS as readonly string[]).includes(value);
}

/**
 * Read a route from a location hash such as `window.location.hash`. The hash must
 * be exactly `#/` followed by known segments; a missing slash, a trailing slash, a
 * query string, an unknown step or tab, or a malformed percent sequence all give
 * the default route.
 */
export function parseRoute(hash: string): Route {
  if (!hash.startsWith('#/')) return DEFAULT_ROUTE;
  let segments: string[];
  try {
    segments = hash.slice(2).split('/').map(decodeURIComponent);
  } catch {
    return DEFAULT_ROUTE;
  }
  const [name, tab, ...rest] = segments;
  if (rest.length > 0) return DEFAULT_ROUTE;
  if (tab === undefined) {
    if (name === 'specimen' || name === 'data' || name === 'publish') return { name };
    return DEFAULT_ROUTE;
  }
  if (name === 'visualize' && isVisualizeTab(tab)) return { name, tab };
  return DEFAULT_ROUTE;
}

/** Write a route as a location hash, the inverse of {@link parseRoute}. */
export function formatRoute(route: Route): string {
  return route.name === 'visualize' ? `#/visualize/${route.tab}` : `#/${route.name}`;
}

/** A route the editor shows: every route except the specimen page. */
export type EditorRoute = Exclude<Route, { name: 'specimen' }>;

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

/** The step footer's destinations from `route`: without data only Data can proceed. */
export function stepFooter(route: EditorRoute, hasData: boolean): StepFooterRoutes {
  const proceed = hasData || route.name === 'data' ? nextRoute(route) : null;
  return { back: previousRoute(route), proceed };
}
