/**
 * The choices the Color section's Value and Palette selects list for a choropleth: the columns
 * that can be a measure, and the palettes by the names the chart Palette control shows, each with
 * its strip of colors. Pure.
 */
import {
  DIVERGING_PALETTES,
  type GeoMapSpec,
  resolveSchemeName,
  resolveTheme,
} from '@opendata-ai/openchart-core';
import { placeColumns } from '@openstudio/core/operations/map-input';
import type { StudioProject } from '@openstudio/core/project';
import { PALETTES, paletteName } from '@openstudio/core/refine/palettes';
import type { SelectOption } from '../../../../ui';
import { fieldOptions } from '../../../field-options';

/** The id the palette select gives the theme's own ramp, which names no scheme. */
export const THEME_PALETTE = 'theme';

/** One palette the select lists: its id (the scheme, or {@link THEME_PALETTE}), name and colors. */
export interface PaletteOption {
  id: string;
  name: string;
  colors: string[];
}

/** The columns the map can color by: every column but its place columns and `Region id`. */
export function measureOptions(project: StudioProject, map: GeoMapSpec): SelectOption<string>[] {
  const places = project.geography?.match?.columns ?? [];
  const measures = placeColumns(map).filter((column) => !places.includes(column));
  return fieldOptions(map.data, map.fields, measures);
}

/** The palette's stops: the scheme's, or the theme's default sequential ramp for none. */
function stopsOf(map: GeoMapSpec, scheme: string | null): string[] {
  const named = scheme === null ? undefined : resolveSchemeName(scheme);
  if (named) return named;
  const { sequential, defaultSequential } = resolveTheme(map.theme).colors;
  return sequential[defaultSequential] ?? Object.values(sequential)[0] ?? [];
}

/** The scheme the map's color names, or null for the theme's ramp. */
export function schemeOf(map: GeoMapSpec): string | null {
  return map.encoding.color?.scale?.scheme ?? null;
}

/**
 * The palettes for a numeric measure, in the chart control's order and names, plus the map's own
 * scheme when it is one the list lacks, so the select always shows what the map uses.
 */
export function paletteOptions(map: GeoMapSpec): PaletteOption[] {
  const listed = PALETTES.map(({ scheme, name }) => ({
    id: scheme ?? THEME_PALETTE,
    name,
    colors: stopsOf(map, scheme),
  }));
  const current = schemeOf(map);
  if (current === null || listed.some(({ id }) => id === current)) return listed;
  return [...listed, { id: current, name: paletteName(current), colors: stopsOf(map, current) }];
}

/** The one option a text measure's disabled palette shows: the theme's category colors. */
export function categoryPalette(map: GeoMapSpec): PaletteOption {
  return { id: THEME_PALETTE, name: 'Theme', colors: resolveTheme(map.theme).colors.categorical };
}

/** True when `scheme` has a middle, so a scale in it can take a midpoint. */
export function isDiverging(scheme: string | null): boolean {
  return scheme !== null && Object.hasOwn(DIVERGING_PALETTES, scheme);
}
