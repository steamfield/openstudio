/** The links in a table's Image columns and the Publish checks their load results give. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { BROKEN_LOGO, countriesTable } from '../../test/table-fixtures';
import {
  type ImageColumnResult,
  imageCheckMessages,
  imageLinks,
  type LinkStatus,
  MAX_IMAGE_LINKS,
} from './image-links';

/** Two Logo links on a site that refuses the export's CORS fetch but serves the page. */
const BLOCKED_LOGOS = ['https://flags.example.org/jp.png', 'https://flags.example.org/br.png'];

/** The countries table with Logo shown as Image, and `logos` in place of the first rows' links. */
function withLogoImages(logos: Record<number, string | null> = {}): TableSpec {
  return {
    ...countriesTable,
    data: countriesTable.data.map((row, index) =>
      index in logos ? { ...row, logo: logos[index] } : row,
    ),
    columns: countriesTable.columns.map((column) =>
      column.key === 'logo' ? { ...column, image: {} } : column,
    ),
  };
}

function logosOf(spec: TableSpec): unknown[] {
  return spec.data.map((row) => row.logo);
}

/** A loader that knows how each link loads: the broken one fails, the blocked ones are refused. */
function load(link: string): LinkStatus {
  if (link === BROKEN_LOGO) return 'failed';
  return BLOCKED_LOGOS.includes(link) ? 'blocked' : 'ok';
}

/** Every Image column's links with how `load` says each loaded. */
function checked(spec: TableSpec): ImageColumnResult[] {
  return imageLinks(spec).map((column) => ({ ...column, statuses: column.links.map(load) }));
}

const NOT_LOADED = '1 of 8 images in the Logo column did not load. Fix the links in Data.';
const PLACEHOLDERS =
  '2 of 8 images in the Logo column will be placeholders in the PNG export, because their site does not allow it. The published table still shows them.';

describe('imageLinks', () => {
  it('collects the links of the column shown as Image, in row order', () => {
    const spec = withLogoImages();
    const links = logosOf(spec);
    expect(imageLinks(spec)).toEqual([{ column: 'logo', heading: 'Logo', links }]);
  });

  it('collects each link once and skips empty cells', () => {
    const spec = withLogoImages({ 1: countriesTable.data[0].logo as string, 2: null });
    const [france, , , ...rest] = logosOf(countriesTable);
    expect(imageLinks(spec)).toEqual([
      { column: 'logo', heading: 'Logo', links: [france, ...rest] },
    ]);
  });

  it('collects at most 200 distinct links, the first in row order', () => {
    const links = Array.from(
      { length: 250 },
      (_, index) => `https://flags.example.org/${index}.png`,
    );
    const spec: TableSpec = {
      ...withLogoImages(),
      data: links.map((logo, index) => ({
        ...countriesTable.data[0],
        country: `Country ${index + 1}`,
        logo,
      })),
    };
    expect(imageLinks(spec)).toEqual([
      {
        column: 'logo',
        heading: 'Logo',
        links: links.slice(0, MAX_IMAGE_LINKS),
        incomplete: true,
      },
    ]);
  });

  it('flags a partial check only after 200 distinct links, even across columns', () => {
    const data = Array.from({ length: 200 }, (_, i) => ({ flag: String(i), logo: String(i) }));
    const spec = {
      ...withLogoImages(),
      columns: [
        { key: 'flag', image: {} },
        { key: 'logo', image: {} },
      ],
      data,
    };
    expect(imageCheckMessages(checked(spec))).toEqual([]);
    expect(
      imageCheckMessages(checked({ ...spec, data: [...data, { flag: '1', logo: '200' }] })),
    ).toEqual([
      'Only the first 200 distinct image links were checked. Review the remaining links in Data.',
    ]);
  });

  it('ignores columns not shown as Image, even when they hold links', () => {
    expect(imageLinks(countriesTable)).toEqual([]);
  });

  it('ignores a column with image settings that the engine draws as a bar', () => {
    const spec = withLogoImages();
    const asBar: TableSpec = {
      ...spec,
      columns: spec.columns.map((column) =>
        column.key === 'logo' ? { ...column, bar: {} } : column,
      ),
    };
    expect([imageLinks(spec).length, imageLinks(asBar)]).toEqual([1, []]);
  });
});

describe('imageCheckMessages', () => {
  it('says how many images did not load for a link that fails both ways', () => {
    expect(imageCheckMessages(checked(withLogoImages()))).toEqual([NOT_LOADED]);
  });

  it('says how many images will be placeholders for links that fail only the export fetch', () => {
    const spec = withLogoImages({
      1: BLOCKED_LOGOS[0],
      2: BLOCKED_LOGOS[1],
      7: 'https://flags.example.org/in.png',
    });
    expect(imageCheckMessages(checked(spec))).toEqual([PLACEHOLDERS]);
  });

  it('gives a column with both kinds both messages, the links that did not load first', () => {
    const spec = withLogoImages({ 1: BLOCKED_LOGOS[0], 2: BLOCKED_LOGOS[1] });
    expect(imageCheckMessages(checked(spec))).toEqual([NOT_LOADED, PLACEHOLDERS]);
  });

  it('gives no message when every link loads', () => {
    const spec = withLogoImages({ 7: 'https://flags.example.org/in.png' });
    expect(imageCheckMessages(checked(spec))).toEqual([]);
  });
});

describe('the PNG export draws all pages', () => {
  const twoPerPage: TableSpec = { ...withLogoImages(), pagination: { pageSize: 2 } };
  const brokenRow = countriesTable.data.findIndex((row) => row.logo === BROKEN_LOGO);
  const blockedOn = (row: number): TableSpec => ({
    ...twoPerPage,
    data: twoPerPage.data.map((each, index) =>
      index === row ? { ...each, logo: BLOCKED_LOGOS[0] } : each,
    ),
  });

  it('gives a placeholder message for a blocked link only past page 1', () => {
    const messages = imageCheckMessages(checked(blockedOn(5)));
    expect(messages).toEqual([
      NOT_LOADED,
      '1 of 8 images in the Logo column will be placeholders in the PNG export, because their site does not allow it. The published table still shows them.',
    ]);
  });

  it('still says a link past page 1 did not load, out of every link in the column', () => {
    expect(brokenRow).toBeGreaterThanOrEqual(2);
    expect(imageCheckMessages(checked(twoPerPage))).toEqual([NOT_LOADED]);
  });

  it('counts a blocked link on page 1 out of all the links', () => {
    expect(imageCheckMessages(checked(blockedOn(1)))).toEqual([
      NOT_LOADED,
      '1 of 8 images in the Logo column will be placeholders in the PNG export, because their site does not allow it. The published table still shows them.',
    ]);
  });

  it('checks the same links after sorting', () => {
    const sorted: TableSpec = { ...blockedOn(1), sort: { column: 'country', direction: 'asc' } };
    expect(imageCheckMessages(checked(sorted))).toEqual([
      NOT_LOADED,
      '1 of 8 images in the Logo column will be placeholders in the PNG export, because their site does not allow it. The published table still shows them.',
    ]);
  });
});
