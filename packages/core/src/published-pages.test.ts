/** Hosted pages: every key and reference, what reaches readers, refusals, and the fingerprint. */
import { describe, expect, it } from 'vitest';
import { choroplethProject } from '../test/fixtures/map-geographies';
import { chartProject } from '../test/generate/charts';
import { dataTable, tableSpec } from '../test/generate/tables-custom';
import { withoutBundledGeometry } from './geography/reference';
import { REGION_KEY_FIELD } from './geography/types';
import { applyOperation } from './operations/apply';
import type { OperationCall } from './operations/types';
import { newProject, type StudioProject } from './project';
import {
  type PublishedFile,
  publishedFingerprint,
  publishedVersion,
  type VersionInput,
} from './published-folder';
import { PublishedLayoutError } from './published-layout';
import { unavailablePage } from './published-page';
import type { ShippedData } from './shipped-data';

const RUNTIME = 'a'.repeat(64);
const INTER = 'c'.repeat(64);
const ID = 'Xy7pQ2mN9k';
const URL = `https://cdn.example.org/c/${ID}/`;

function versionInput(overrides: Partial<VersionInput> = {}): VersionInput {
  return {
    publicId: ID,
    version: 3,
    base: 'https://cdn.example.org/',
    manifest: {
      runtime: RUNTIME,
      loader: 'embed.js',
      entry: 'runtime/runtime.js',
      styles: 'runtime/openchart.css',
      files: [],
    },
    assets: ['embed.js', 'runtime/runtime.js', 'runtime/chunk-1a.js', 'runtime/openchart.css'].map(
      (path, index) => ({ path, bytes: new Uint8Array([index]) }),
    ),
    fonts: [
      {
        family: 'Inter',
        weight: '100 900',
        style: 'normal',
        bytes: new Uint8Array([7]),
        bundledHash: INTER,
      },
      { family: 'Herald', weight: '400', style: 'italic', bytes: new Uint8Array([8]) },
    ],
    fallback: { width: 640, height: 400, bytes: new Uint8Array([9]) },
    noindex: true,
    csv: ({ columns, rows }) =>
      [columns, ...rows.map((row) => columns.map((c) => row[c]))].join('\n'),
    ...overrides,
  };
}

function edited(project: StudioProject, ...calls: OperationCall[]): StudioProject {
  let next = project;
  for (const call of calls) {
    const result = applyOperation(next, call, { now: () => 0, newId: () => 'id' });
    if (!result.ok) throw new Error(result.message);
    next = result.project;
  }
  return next;
}

/** A line chart of Rate by Year whose table also holds a private Note column. */
function ratesChart(title = 'Rates') {
  return chartProject('line', {
    title,
    subtitle: 'All years',
    refine: 0,
    table: dataTable(
      [
        { Year: 2023, Rate: 2, Note: 'private' },
        { Year: 2025, Rate: 4, Note: 'secret' },
      ],
      { roles: { labels: ['Year'], values: ['Rate'] } },
    ),
  });
}

const offerData = (columns: string[]): OperationCall => ({
  name: 'published.setGetTheData',
  input: { columns },
});

function page(files: PublishedFile[], key: string): string {
  const contents = files.find((file) => file.key === key)?.contents;
  if (typeof contents !== 'string') throw new Error(`Missing text file ${key}.`);
  return contents;
}

describe('publishedVersion', () => {
  it('writes each file once under its shared, numbered or stable key with its type and cache class', () => {
    const { files } = publishedVersion(
      edited(ratesChart(), offerData(['Year', 'Rate'])),
      versionInput(),
    );
    const listed = files
      .map(({ key, cache, contentType }) => ({ key, cache, contentType }))
      .sort((a, b) => a.key.localeCompare(b.key));
    const html = 'text/html; charset=utf-8';
    const js = 'text/javascript; charset=utf-8';
    expect(listed).toEqual([
      { key: `c/${ID}/embed.js`, cache: 'stable', contentType: js },
      { key: `c/${ID}/fallback.png`, cache: 'stable', contentType: 'image/png' },
      { key: `c/${ID}/index.html`, cache: 'stable', contentType: html },
      { key: `c/${ID}/v/3/data.csv`, cache: 'version', contentType: 'text/csv; charset=utf-8' },
      { key: `c/${ID}/v/3/fallback.png`, cache: 'version', contentType: 'image/png' },
      { key: `c/${ID}/v/3/fonts/font-2.woff2`, cache: 'version', contentType: 'font/woff2' },
      {
        key: `c/${ID}/v/3/fonts/fonts.css`,
        cache: 'version',
        contentType: 'text/css; charset=utf-8',
      },
      { key: `c/${ID}/v/3/index.html`, cache: 'version', contentType: html },
      { key: `fonts/${INTER}.woff2`, cache: 'shared', contentType: 'font/woff2' },
      { key: `runtime/${RUNTIME}/chunk-1a.js`, cache: 'shared', contentType: js },
      {
        key: `runtime/${RUNTIME}/openchart.css`,
        cache: 'shared',
        contentType: 'text/css; charset=utf-8',
      },
      { key: `runtime/${RUNTIME}/runtime.js`, cache: 'shared', contentType: js },
    ]);
    expect(files.find((file) => file.key === `c/${ID}/embed.js`)?.contents).toEqual(
      new Uint8Array([0]),
    );
    expect(files.find((file) => file.key === `fonts/${INTER}.woff2`)?.contents).toEqual(
      new Uint8Array([7]),
    );
  });

  it('points the stable and numbered pages at numbered assets and the pinned runtime only', () => {
    const { files } = publishedVersion(
      edited(ratesChart(), offerData(['Year', 'Rate'])),
      versionInput(),
    );
    const stable = page(files, `c/${ID}/index.html`);
    expect(page(files, `c/${ID}/v/3/index.html`)).toBe(stable);
    const references = [...stable.matchAll(/(?:href|src|content)="(https:[^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(references).toEqual([
      URL,
      URL,
      `${URL}v/3/fallback.png`,
      `https://cdn.example.org/runtime/${RUNTIME}/openchart.css`,
      `${URL}v/3/fonts/fonts.css`,
      `${URL}v/3/data.csv`,
      `${URL}v/3/fallback.png`,
      `https://cdn.example.org/runtime/${RUNTIME}/runtime.js`,
    ]);
    expect(JSON.parse(/id="openstudio-chart">([^<]*)</.exec(stable)?.[1] ?? '').runtime).toBe(
      RUNTIME,
    );
  });

  it('names shared bundled faces and numbered uploaded faces in fonts.css', () => {
    const { files } = publishedVersion(ratesChart(), versionInput());
    expect(page(files, `c/${ID}/v/3/fonts/fonts.css`)).toBe(
      [
        `@font-face { font-family: "Inter"; font-weight: 100 900; font-style: normal; src: url("https://cdn.example.org/fonts/${INTER}.woff2") format("woff2"); font-display: swap; }`,
        `@font-face { font-family: "Herald"; font-weight: 400; font-style: italic; src: url("${URL}v/3/fonts/font-2.woff2") format("woff2"); font-display: swap; }`,
      ].join('\n'),
    );
  });

  it('writes the CSV from the Get the data columns only, and no private column reaches any file', () => {
    const offered: ShippedData['getTheData'][] = [];
    const project = edited(ratesChart(), offerData(['Rate']));
    const { files } = publishedVersion(
      project,
      versionInput({
        csv: (data) => {
          offered.push(data);
          return 'Rate\n2\n4';
        },
      }),
    );
    expect(offered).toEqual([{ columns: ['Rate'], rows: [{ Rate: 2 }, { Rate: 4 }] }]);
    expect(files.find((file) => file.key === `c/${ID}/v/3/data.csv`)?.contents).toBe('Rate\n2\n4');
    const text = files.flatMap(({ contents }) => (typeof contents === 'string' ? [contents] : []));
    expect(text.filter((contents) => /private|secret|_rowId/.test(contents))).toEqual([]);
  });

  it('writes no CSV and no data link when Get the data is off', () => {
    const { files, snippets } = publishedVersion(
      ratesChart(),
      versionInput({
        csv: () => {
          throw new Error('Unexpected CSV');
        },
      }),
    );
    expect(files.filter((file) => file.key.endsWith('.csv'))).toEqual([]);
    expect(page(files, `c/${ID}/index.html`)).not.toContain('text/csv');
    expect(snippets.iframe).toContain('height="424"');
  });

  it('keeps region keys out of a map CSV while the map page still draws', () => {
    const offered: ShippedData['getTheData'][] = [];
    const project = edited(choroplethProject(), offerData(['State', 'Rate']));
    const { files } = publishedVersion(
      project,
      versionInput({
        csv: (data) => {
          offered.push(data);
          return 'csv';
        },
      }),
    );
    expect(offered).toHaveLength(1);
    expect(offered[0]?.columns).toEqual(['State', 'Rate']);
    expect(offered[0]?.rows.filter((row) => REGION_KEY_FIELD in row)).toEqual([]);
    expect(page(files, `c/${ID}/index.html`)).toContain(`<img src="${URL}v/3/fallback.png"`);
  });

  it('gives a table an HTML fallback with escaped headers and cells in place of the image', () => {
    const project = newProject(
      tableSpec([{ Team: 'A & <B>', Score: 3 }], {
        chrome: { title: 'Scores' },
        columns: [{ key: 'Team', label: 'Team "name"' }, { key: 'Score' }],
      }),
    );
    const stable = page(publishedVersion(project, versionInput()).files, `c/${ID}/index.html`);
    const embed = /<div id="openstudio-embed">(.*)<\/div>/.exec(stable)?.[1];
    expect(embed).toBe(
      '<table><caption>Scores</caption><thead><tr><th scope="col">Team &quot;name&quot;</th><th scope="col">Score</th></tr></thead><tbody><tr><td>A &amp; &lt;B&gt;</td><td>3</td></tr></tbody></table><footer data-openstudio-footer>Made with OpenStudio</footer>',
    );
  });

  it('escapes the title and description in every tag and carries the social card and robots policy', () => {
    const project = ratesChart('<script>alert("x")</script> & co');
    const { files, title, snippets } = publishedVersion(project, versionInput());
    const stable = page(files, `c/${ID}/index.html`);
    const escaped = '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; co';
    expect(title).toBe('<script>alert("x")</script> & co');
    expect(stable).not.toContain('<script>alert');
    expect(snippets.responsive).not.toContain('<script>alert');
    expect(stable).toContain(`<title>${escaped}</title>`);
    expect(stable).toContain(`<meta property="og:title" content="${escaped}">`);
    expect(stable).toContain('<meta name="description" content="All years">');
    expect(stable).toContain(`<meta property="og:image" content="${URL}v/3/fallback.png">`);
    expect(stable).toContain('<meta name="robots" content="noindex">');
    const indexed = page(
      publishedVersion(project, versionInput({ noindex: false })).files,
      `c/${ID}/index.html`,
    );
    expect(indexed).not.toContain('name="robots"');
  });

  it('puts the report link in the footer inside the measured container', () => {
    const { files } = publishedVersion(
      ratesChart(),
      versionInput({ reportUrl: 'https://github.com/example/issues/new?template=report.md' }),
    );
    expect(page(files, `c/${ID}/index.html`)).toContain(
      '<footer data-openstudio-footer>Made with OpenStudio · <a href="https://github.com/example/issues/new?template=report.md" target="_blank" rel="noopener noreferrer">Report this chart</a></footer></div>',
    );
    expect(() =>
      publishedVersion(ratesChart(), versionInput({ reportUrl: 'javascript:alert(1)' })),
    ).toThrow('is not an http(s) address');
  });

  it('gives version-free snippets whose iframe height includes the footer and data link', () => {
    const { url, height, snippets } = publishedVersion(
      edited(ratesChart(), offerData(['Rate'])),
      versionInput(),
    );
    expect(url).toBe(URL);
    expect(height).toBe(400 + 24 + 26);
    expect(snippets).toEqual({
      responsive: `<div data-openstudio="${URL}" title="Rates"></div>\n<script async src="${URL}embed.js"></script>`,
      iframe: `<iframe src="${URL}index.html" title="Rates" width="100%" height="450" style="border:0"></iframe>`,
      image: expect.stringMatching(
        new RegExp(
          `^<a href="${URL}"><img src="${URL}fallback.png" alt="[^"]+" width="640" height="400"></a>$`,
        ),
      ),
    });
  });

  it('refuses a font weight or style that would add CSS of its own', () => {
    for (const font of [
      { weight: '400; } body { display: none', style: 'normal' },
      { weight: '400', style: 'italic; } * { color: red' },
    ])
      expect(() =>
        publishedVersion(
          ratesChart(),
          versionInput({ fonts: [{ family: 'Evil', bytes: new Uint8Array(), ...font }] }),
        ),
      ).toThrow('The Evil font has an unusable weight or style.');
  });

  it.each([
    ['a public id with a slash', { publicId: '../abcdefg' }],
    ['a short public id', { publicId: 'abc' }],
    ['version zero', { version: 0 }],
    ['a fractional version', { version: 1.5 }],
    ['a base without a trailing slash', { base: 'https://cdn.example.org/p' }],
    ['a base with a query', { base: 'https://cdn.example.org/?x=1/' }],
    ['a non-web base', { base: 'javascript:alert(1)//' }],
    [
      'a bundled font hash outside sha256',
      {
        fonts: [
          {
            family: 'Inter',
            weight: '400',
            style: 'normal',
            bytes: new Uint8Array(),
            bundledHash: '../x',
          },
        ],
      },
    ],
  ] satisfies [string, Partial<VersionInput>][])('refuses %s', (_name, overrides) => {
    expect(() => publishedVersion(ratesChart(), versionInput(overrides))).toThrow(
      PublishedLayoutError,
    );
  });

  it.each([
    ['an uppercase runtime hash', 'A'.repeat(64), 'runtime/chunk.js'],
    ['a runtime path that climbs', RUNTIME, 'runtime/../secrets.js'],
    ['a runtime path with a backslash', RUNTIME, 'runtime/x\\y.js'],
  ])('refuses %s', (_name, runtime, path) => {
    const input = versionInput();
    input.manifest = { ...input.manifest, runtime };
    input.assets = [...input.assets, { path, bytes: new Uint8Array() }];
    expect(() => publishedVersion(ratesChart(), input)).toThrow(PublishedLayoutError);
  });
});

describe('unavailablePage', () => {
  it('keeps the last height, says the chart is gone and loads only the runtime to report it', () => {
    const panel = unavailablePage(437.2, `https://cdn.example.org/runtime/${RUNTIME}/runtime.js`);
    expect(panel).toContain(
      '<div id="openstudio-embed"><p>This chart is no longer available</p></div>',
    );
    expect(panel).toContain('#openstudio-embed{box-sizing:border-box;height:438px;');
    expect([...panel.matchAll(/<script[^>]*>/g)].map((m) => m[0])).toEqual([
      `<script type="module" src="https://cdn.example.org/runtime/${RUNTIME}/runtime.js">`,
    ]);
  });

  it.each([
    [0, 'https://cdn.example.org/runtime.js', 'is not a usable panel height'],
    [10_001, 'https://cdn.example.org/runtime.js', 'is not a usable panel height'],
    [400, 'javascript:alert(1)', 'is not an http(s) address'],
  ])('refuses height %d with entry %s', (height, entry, message) => {
    expect(() => unavailablePage(height, entry)).toThrow(message);
  });
});

describe('publishedFingerprint', () => {
  it('ignores the source rows, the writer and whether bundled boundaries are attached', () => {
    const map = choroplethProject();
    const stamp = publishedFingerprint(map);
    expect(publishedFingerprint(withoutBundledGeometry(map))).toBe(stamp);
    expect(publishedFingerprint({ ...map, writtenBy: 'later', source: [], recipe: [] })).toBe(
      stamp,
    );
    expect(publishedFingerprint(map)).toMatch(/^[0-9a-f]{16}$/);
  });

  it('ignores the order keys were written in', () => {
    const project = ratesChart();
    const reordered = {
      ...project,
      spec: Object.fromEntries(Object.entries(project.spec).reverse()),
    };
    expect(publishedFingerprint(reordered as StudioProject)).toBe(publishedFingerprint(project));
  });

  it.each([
    [
      'the title',
      (p: StudioProject) => edited(p, { name: 'text.set', input: { key: 'title', text: 'Other' } }),
    ],
    [
      'the published columns',
      (p: StudioProject) =>
        edited(p, { name: 'published.setColumns', input: { columns: ['Year', 'Rate', 'Note'] } }),
    ],
    ['Get the data', (p: StudioProject) => edited(p, offerData(['Rate']))],
    [
      'the theme',
      (p: StudioProject) => edited(p, { name: 'theme.setDarkMode', input: { mode: 'force' } }),
    ],
  ])('changes with %s', (_name, change) => {
    const project = ratesChart();
    expect(publishedFingerprint(change(project))).not.toBe(publishedFingerprint(project));
  });
});
