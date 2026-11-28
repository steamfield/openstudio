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
