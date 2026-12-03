/**
 * The tables section's build-time still: the script's end state, the rows
 * searched for "a" and sorted by 2024, drawn by OpenChart's static renderer,
 * which takes a table's search and sort as state (`staticSvg` draws a table
 * only as its spec orders it, unsearched). Build time and tests only; the
 * island never loads the static renderer.
 */
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { END_SORT, TABLE_SEARCH } from '../../../landing/tables';
import { specFor } from '../../../lib/studio-demo';
import { END_PROJECT } from './table-states';

/** The table at the end of the script, as standalone SVG `width` wide. */
export function tableStill(width: number, idPrefix: string): string {
  return renderStaticSVG(specFor(END_PROJECT, { width }), {
    width,
    darkMode: 'off',
    idPrefix,
    table: { search: TABLE_SEARCH, sort: END_SORT },
  });
}
