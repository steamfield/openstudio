/** Compares two lists of settings and says which parts differ. */
import { sameJson } from '../document';
import { PAINTED_AXIS } from './encoding-settings';
import type { ChartPart } from './names';
import { type Setting, withoutEmpty } from './settings';

/** What an absent setting means, where a control writes the same thing out in full. */
const DEFAULTS: Readonly<Record<string, unknown>> = {
  'project.published': { columns: 'chart' },
  'project.sourceReading': { headerRow: true, transposed: false },
  'spec.watermark': true,
  'spec.animation': true,
  'spec.chrome.logo': true,
  'spec.crosshair': false,
  'spec.display': 'full',
  'spec.labels': { density: 'auto' },
  'spec.mark.interpolate': 'monotone',
  'spec.mark.point': false,
  'spec.geo': { zoom: false },
  'spec.search': false,
  'spec.pagination': false,
  'spec.stickyFirstColumn': false,
  'spec.striped': false,
  'spec.density': 'regular',
  'spec.totalRow': false,
  'spec.mobileLayout': 'cards',
};

/** The breaks of map steps that may be equal ranges, which move with the rows and their places. */
export const STEP_BREAKS = 'spec.encoding.color.breaks';

/** Whether a change gives a map other rows, places or values, so its equal steps are cut again. */
function recutsSteps({ part, path }: Setting): boolean {
  if (part === 'map') return path === 'project.geography' || path.endsWith('.field');
  return part === 'data' || part === 'recipe';
}

type Values = Map<string, Setting>;

/** The settings that say something, by part and path: neither empty nor what absent means. */
function authored(settings: readonly Setting[]): Values {
  const values: Values = new Map();
  for (const { part, path, value } of settings) {
    // In a table's columns an empty object is a setting: `bar: {}` draws bars in the cells.
    const kept = part === 'table' ? value : withoutEmpty(value);
    if (kept === undefined || (Object.hasOwn(DEFAULTS, path) && sameJson(kept, DEFAULTS[path])))
      continue;
    values.set(`${part} ${path}`, { part, path, value: kept });
  }
  return values;
}

/**
 * Whether another change wrote this setting, so it isn't a choice of its own. A highlight colors
 * each bar by its own name, which is how the rest are muted, and a table that becomes a chart
 * gets the settings that fit a chart to its width, which have no control. Equal steps are cut
 * again whenever the map's rows change.
 */
function setByAnotherChange({ path }: Setting, changed: readonly Setting[]): boolean {
  if (path.endsWith(`.${PAINTED_AXIS}`)) return changed.some(({ part }) => part === 'highlight');
  if (path === STEP_BREAKS) return changed.some(recutsSteps);
  return path === 'spec.responsive' && changed.some((other) => other.path === 'spec.type');
}

/** The parts with at least one setting that differs, in no particular order. */
export function differingParts(
  before: readonly Setting[],
  after: readonly Setting[],
): Set<ChartPart> {
  const [old, next] = [authored(before), authored(after)];
  const changed = [...new Map([...old, ...next])]
    .filter(([key]) => !sameJson(old.get(key)?.value, next.get(key)?.value))
    .map(([, setting]) => setting);
  return new Set(
    changed.filter((setting) => !setByAnotherChange(setting, changed)).map(({ part }) => part),
  );
}
