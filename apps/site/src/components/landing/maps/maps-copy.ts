/**
 * The maps section's words, apart from its heading (in landing/copy.ts with the page's other
 * headings): the lede, the two facts beside the map, the links, the map's own title and
 * description, and the registry's name for the island. Every statement is something a reader can
 * check in the editor. Pure data, read at build time and by the island.
 */

/** Where the maps guide lives. */
export const MAPS_DOCS_URL = '/docs/make-the-chart/maps/';

export const mapsCopy = {
  lede: 'OpenStudio matches place names or codes to regions. Review any it can’t match, then pick the right region or leave it off the map.',
  /** What else the editor does with maps, each a fact the reader can check. */
  facts: [
    'US states, US counties, world countries and European countries are built in, or upload your own GeoJSON or TopoJSON boundaries.',
    'A symbol map sizes a symbol by a column, placed at each row’s latitude and longitude or at the center of its region.',
  ],
  editorLink: 'Make a map',
  docsLink: 'Read the maps guide',
  /** The map's headline and description, as an author would write them in Annotate. */
  title: 'Unemployment ranged from 2.0% in South Dakota to 5.4% in DC',
  subtitle: 'Unemployed share of the labor force by state, October 2026, %',
};

/** Registry metadata; a landing island with no script has one implicit chapter. */
export const mapsMeta = { title: 'A choropleth of state unemployment', chapters: [] };
