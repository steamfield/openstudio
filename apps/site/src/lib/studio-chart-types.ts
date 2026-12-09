/**
 * The chart types reference, read from core's gallery metadata at build time:
 * each gallery group in order, and for each type its name, id, a line on what
 * it draws and the columns it asks for under Columns. The docs page and its
 * Markdown export both render this list, so they follow the gallery.
 */
import { CHART_TYPE_METADATA, GALLERY_GROUPS } from '@openstudio/core/chart-types/metadata';
import type { GalleryGroup, GalleryTypeId, RoleDef } from '@openstudio/core/chart-types/types';

export type { GalleryGroup };

/**
 * What each type draws, in a line. Core has no prose for this, so the site
 * writes it; the record's type makes a new gallery type fail to compile until
 * it has a line here.
 */
const DRAWS: Readonly<Record<GalleryTypeId, string>> = {
  bar: 'One horizontal bar per label',
  'stacked-bar': 'Horizontal bars split into colored segments',
  'grouped-bar': 'Horizontal bars side by side for each label, colored by group',
  'split-bars': 'One panel of horizontal bars per group, side by side',
  lollipop: 'A dot at the end of a thin line for each label',
  dot: 'Dots along a value axis, one row per label',
  range: 'A bar from a start value to an end value for each label',
  column: 'One vertical bar per label',
  'stacked-column': 'Vertical bars split into colored segments',
  'grouped-column': 'Vertical bars side by side for each label, colored by group',
  line: 'A line per series across the labels',
  area: 'A filled area under each series',
  'stacked-area': 'Filled areas stacked on top of each other',
  pie: 'A full circle of slices',
  donut: 'A ring of slices',
  'election-donut': 'A half ring of slices',
  histogram: 'Counts of values in bins',
  point: 'A point per row at its x and y values',
  table: 'The rows as a table',
  choropleth: 'Regions of a map shaded by a value',
  symbolMap: 'A symbol per row, at its coordinates or its region’s center, sized by a value',
};

/** The Columns cell of each type with no column pickers: where its columns are chosen instead. */
const NO_PICKERS: Readonly<Partial<Record<GalleryTypeId, string>>> = {
  table: 'None. The table settings choose which columns show and how',
  choropleth: 'None. Refine chooses the place column and the value to color by',
  symbolMap:
    'None. Refine chooses the coordinate or place columns and what sizes and colors the symbols',
};

/** One gallery type as the reference lists it. */
export interface ChartTypeRow {
  name: string;
  id: GalleryTypeId;
  draws: string;
  /** Its column pickers in words, such as "Labels (text or date), Values (number)". */
  columns: string;
}

/** One gallery group and its types, in gallery order. */
export interface ChartTypeGroup {
  name: GalleryGroup;
  types: ChartTypeRow[];
}

/**
 * Every gallery group with its types, in gallery order.
 * @throws {Error} Naming the id when a gallery group lists a type core has no metadata for.
 */
export function chartTypeGroups(): ChartTypeGroup[] {
  return GALLERY_GROUPS.map(({ name, types }) => ({
    name,
    types: types.map((id) => {
      const meta = CHART_TYPE_METADATA.find((entry) => entry.id === id);
      if (!meta) throw new Error(`Gallery type "${id}" has no entry in CHART_TYPE_METADATA.`);
      return { name: meta.name, id, draws: DRAWS[id], columns: columnsCell(id, meta.roles) };
    }),
  }));
}

/**
 * The anchor id of a gallery group's heading on the chart types page, such as
 * "group-lines-and-areas". The page and the docs home's links both use it.
 */
export function groupAnchor(name: string): string {
  return `group-${name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}`;
}

/** The sentence that opens the list: how many types and groups the gallery has. */
export function chartTypeCountSentence(groups: readonly ChartTypeGroup[]): string {
  const types = groups.reduce((count, group) => count + group.types.length, 0);
  return `The editor's gallery has ${types} chart types in ${groups.length} groups, listed here in gallery order.`;
}

/** The same list as Markdown, for the page's .md export and llms-full.txt. */
export function chartTypeListMarkdown(): string {
  const groups = chartTypeGroups();
  const sections = groups.map(({ name, types }) =>
    [
      `### ${name}`,
      '',
      '| Type | Id | Draws | Columns |',
      '| --- | --- | --- | --- |',
      ...types.map((type) => `| ${type.name} | \`${type.id}\` | ${type.draws} | ${type.columns} |`),
    ].join('\n'),
  );
  return [chartTypeCountSentence(groups), ...sections].join('\n\n');
}

/**
 * A type's pickers in words: each role's label, the column types it takes, and whether it's optional or takes several.
 * @throws When the type has no pickers and no line in {@link NO_PICKERS}.
 */
function columnsCell(id: GalleryTypeId, roles: readonly RoleDef[]): string {
  if (roles.length === 0) {
    const instead = NO_PICKERS[id];
    if (!instead)
      throw new Error(`Gallery type "${id}" has no column pickers and no line in NO_PICKERS.`);
    return instead;
  }
  return roles
    .map((role) => {
      const notes = [
        inWords(role.accepts),
        ...(role.stacks ? ['one or more'] : []),
        ...(role.min === 0 ? ['optional'] : []),
      ];
      return `${role.label} (${notes.join(', ')})`;
    })
    .join(', ');
}

/** "number", "text or date", "date, text or number". */
function inWords(items: readonly string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;
}
