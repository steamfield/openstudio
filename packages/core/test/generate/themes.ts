/** Stored themes as a newsroom would have: a house style built on one of the built-in themes. */
import { BUILT_IN_THEMES } from '../../src/theme/built-in';
import type { StudioTheme } from '../../src/theme/types';
import { DEFAULT_SEED, fakerFor } from './seed';

/** What a test can pin on a generated theme. */
export interface ThemeOptions {
  seed?: number;
  /** The theme's name, such as `Riverside Courier`; the id is its slug. */
  name?: string;
  /** The id of the built-in theme it is built on, drawn from the seed unless pinned. */
  base?: 'clarity' | 'broadsheet' | 'wire' | 'high-contrast';
}

const PAPERS = ['Herald', 'Tribune', 'Courier', 'Ledger', 'Gazette', 'Sentinel'];

/** The id a theme named `name` gets: lower case words joined by hyphens. */
export function slugOf(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * A stored theme named for a local paper, with the colors and type of a built-in theme and no
 * uploaded fonts, so it needs no font files to seed.
 * @example themeFixture({ name: 'Riverside Courier' }).id // 'riverside-courier'
 */
export function themeFixture(options: ThemeOptions = {}): StudioTheme {
  const { seed = DEFAULT_SEED } = options;
  const faker = fakerFor(seed, 'theme');
  const name = options.name ?? `${faker.location.city()} ${faker.helpers.arrayElement(PAPERS)}`;
  const base = options.base ?? faker.helpers.arrayElement(BUILT_IN_THEMES).id;
  const built = BUILT_IN_THEMES.find(({ id }) => id === base);
  if (!built) throw new Error(`There is no built-in theme named ${base}.`);
  return {
    ...structuredClone(built),
    id: slugOf(name),
    name,
    footer: { attribution: false },
  };
}
