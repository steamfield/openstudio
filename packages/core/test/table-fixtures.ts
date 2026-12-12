/** A table of countries with a column for every "Show as" kind, and a project that holds it. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { newProject, type StudioProject } from '../src/project';

/** The one Logo link that is not a decodable image; it fails both the export fetch and an image load. */
export const BROKEN_LOGO = 'data:image/png;base64,bm90IGFuIGltYWdl';

const LOGOS = [
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4o6YGAAMKASng8MlTAAAAAElFTkSuQmCC',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN4FcEDAAN+AU+hW/ICAAAAAElFTkSuQmCC',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM41cUCAAN6AVnJoVwJAAAAAElFTkSuQmCC',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQW+wFAAHWAQSeqOZrAAAAAElFTkSuQmCC',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPgmLgJAAHwAUwY6JsKAAAAAElFTkSuQmCC',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNQTX4NAAIkAXSaGkHUAAAAAElFTkSuQmCC',
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOYbPwKAAMNAbHKe2UaAAAAAElFTkSuQmCC',
  BROKEN_LOGO,
];

/**
 * Eight countries. Code has two-letter codes and one null, Logo has eight distinct image links
 * (the last undecodable), Trend has lists of five numbers, Region has five values and Joined has
 * ISO date strings. Seed it through `renderStudio({ project: countriesProject() })`, since CSV
 * cannot hold number lists.
 */
// Keep these authored columns and their settings when reading the table.
export const countriesTable: TableSpec = {
  type: 'table',
  mobileLayout: 'priority',
  pagination: { pageSize: 10 },
  data: [
    {
      country: 'France',
      code: 'FR',
      logo: LOGOS[0],
      trend: [3, 4, 4, 5, 6],
      population: 68_170_000,
      change: 1.2,
      region: 'Europe',
      joined: '1958-01-01',
      notes: 'Founding member of the EEC.',
    },
    {
      country: 'Japan',
      code: 'JP',
      logo: LOGOS[1],
      trend: [5, 4, 3, 3, 2],
      population: 124_500_000,
      change: -0.6,
      region: 'Asia',
      joined: '1956-12-18',
      notes: 'Joined the UN in 1956.',
    },
    {
      country: 'Brazil',
      code: 'BR',
      logo: LOGOS[2],
      trend: [2, 3, 5, 4, 6],
      population: 216_400_000,
      change: 0.5,
      region: 'Americas',
      joined: '1945-10-24',
      notes: 'A founding UN member.',
    },
    {
      country: 'Kenya',
      code: 'KE',
      logo: LOGOS[3],
      trend: [1, 2, 2, 3, 5],
      population: 55_100_000,
      change: 2.0,
      region: 'Africa',
      joined: '1963-12-16',
      notes: 'Admitted after independence.',
    },
    {
      country: 'Australia',
      code: 'AU',
      logo: LOGOS[4],
      trend: [4, 4, 5, 5, 5],
      population: 26_600_000,
      change: 1.3,
      region: 'Oceania',
      joined: '1945-11-01',
      notes: 'Hosted the 2000 Olympics.',
    },
    {
      country: 'Germany',
      code: 'DE',
      logo: LOGOS[5],
      trend: [6, 5, 5, 4, 4],
      population: 84_500_000,
      change: -0.1,
      region: 'Europe',
      joined: '1973-09-18',
      notes: 'Joined with East Germany.',
    },
    {
      country: 'Canada',
      code: null,
      logo: LOGOS[6],
      trend: [3, 3, 4, 4, 5],
      population: 40_100_000,
      change: 1.1,
      region: 'Americas',
      joined: '1945-11-09',
      notes: 'Bilingual at the federal level.',
    },
    {
      country: 'India',
      code: 'IN',
      logo: LOGOS[7],
      trend: [2, 4, 6, 7, 9],
      population: 1_428_600_000,
      change: 0.8,
      region: 'Asia',
      joined: '1945-10-30',
      notes: 'The most populous country.',
    },
  ],
  columns: [
    { key: 'country', label: 'Country', sortable: true, priority: 1 },
    { key: 'code', label: 'Code', priority: 1 },
    { key: 'logo', label: 'Logo', priority: 2 },
    { key: 'trend', label: 'Trend', priority: 2 },
    { key: 'population', label: 'Population', format: ',.0f', sortable: true, priority: 2 },
    { key: 'change', label: 'Change', format: '+.1f', sortable: true, priority: 2 },
    { key: 'region', label: 'Region', priority: 2 },
    { key: 'joined', label: 'Joined', priority: 2 },
    { key: 'notes', label: 'Notes', priority: 3 },
  ],
  chrome: { title: 'Countries at a glance', source: 'Illustrative figures' },
};

/** A fresh project holding a copy of {@link countriesTable}. */
export function countriesProject(): StudioProject {
  return newProject(structuredClone(countriesTable));
}
