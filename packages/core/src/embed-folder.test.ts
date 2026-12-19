import { expect, it } from 'vitest';
import { monthlyRates, springSequence } from '../test/generate/sequence';
import { tableSpec } from '../test/generate/tables-custom';
import { embedDocument } from './embed-document';
import {
  DEFAULT_EMBED_WIDTH,
  type EmbedFolderInput,
  embedFolder,
  embedHeight,
  embedSnippets,
} from './embed-folder';
import { newProject } from './project';
import { readEmbedDocument } from './read-embed-document';

function folderInput(): EmbedFolderInput {
  return {
    slug: 'rates',
    document: embedDocument(
      newProject(
        tableSpec([{ Year: 2025, Rate: 2 }], {
          chrome: { title: 'Rates' },
          a11y: { description: 'Yearly rates' },
        }),
      ),
      { runtime: 'hash', width: DEFAULT_EMBED_WIDTH },
    ),
    runtimeFiles: [
      { path: 'runtime.js', bytes: new Uint8Array([1]) },
      { path: 'chunks/table-abc.js', bytes: new Uint8Array([2]) },
      { path: 'openchart.css', bytes: new Uint8Array([3]) },
    ],
    loader: new Uint8Array([4]),
    entry: 'runtime/runtime.js',
    styles: 'runtime/openchart.css',
    fonts: [{ family: 'Inter', weight: '100 900', style: 'normal', bytes: new Uint8Array([5]) }],
    fallback: { bytes: new Uint8Array([6]), width: 640.2, height: 397 },
  };
}

function page(
  json: string,
  base = 'runtime/',
  title = 'Rates',
  alt = 'Yearly rates',
  data = '',
): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="${base}openchart.css">
<link rel="stylesheet" href="fonts/fonts.css">
<style>body{margin:0}#openstudio-embed img{display:block;max-width:100%;height:auto}</style>
${data}</head>
<body>
<!-- Serve this page over HTTP to load the chart runtime. -->
<div id="openstudio-embed"><img src="fallback.png" alt="${alt}" width="640" height="397"></div>
<script type="application/json" id="openstudio-chart">${json}</script>
<script type="module" src="${base}runtime.js"></script>
</body>
</html>`;
}

it.each([false, true])(
  'builds the exact folder contents with Get the data set to %s',
  (getTheData) => {
    const input = folderInput();
    input.document.getTheData = getTheData;
    input.csv = 'Year,Rate\n2025,2';
    const before = structuredClone(input);
    expect(embedFolder(input)).toEqual({
      files: [
        {
          path: 'rates/index.html',
          contents: page(
            JSON.stringify(input.document),
            'runtime/',
            'Rates',
            'Yearly rates',
            getTheData ? '<link rel="alternate" type="text/csv" href="data.csv">\n' : '',
          ),
        },
        { path: 'rates/embed.js', contents: new Uint8Array([4]) },
        { path: 'rates/runtime/runtime.js', contents: new Uint8Array([1]) },
        { path: 'rates/runtime/chunks/table-abc.js', contents: new Uint8Array([2]) },
        { path: 'rates/runtime/openchart.css', contents: new Uint8Array([3]) },
        {
          path: 'rates/fonts/fonts.css',
          contents:
            '@font-face { font-family: "Inter"; font-weight: 100 900; font-style: normal; src: url("font-1.woff2") format("woff2"); font-display: swap; }',
        },
        { path: 'rates/fonts/font-1.woff2', contents: new Uint8Array([5]) },
        { path: 'rates/fallback.png', contents: new Uint8Array([6]) },
        ...(getTheData ? [{ path: 'rates/data.csv', contents: 'Year,Rate\n2025,2' }] : []),
      ],
    });
    expect(
      embedSnippets(input.slug, input.document.title, embedHeight(input.document, 397)),
    ).toEqual({
      responsive:
        '<div data-openstudio="https://YOUR-SITE/rates/" title="Rates"></div>\n<script async src="https://YOUR-SITE/rates/embed.js"></script>',
      iframe: `<iframe src="https://YOUR-SITE/rates/index.html" title="Rates" width="100%" height="${getTheData ? 423 : 397}" style="border:0"></iframe>`,
    });
    expect(input).toEqual(before);
  },
);

it('escapes inline JSON and HTML text without changing the document read back', () => {
  const input = folderInput();
  input.document.title = '<Rates> & "quotes"';
  input.document.alt = '<Description> & "quotes\'"';
  input.document.spec.data[0].Rate = '</script><img src=x>\u2028&\u2029';
  const result = embedFolder(input);
  const html = result.files[0].contents;
  if (typeof html !== 'string') throw new Error('Expected HTML.');
  const match = html.match(
    /<script type="application\/json" id="openstudio-chart">(.*?)<\/script>/s,
  );
  if (!match) throw new Error('Missing inline document.');
  const json = match[1];
  expect(json.match(/[<>&\u2028\u2029]|<\/script/gi)).toBeNull();
  expect(readEmbedDocument(json)).toEqual(input.document);
  const escaped = JSON.stringify(input.document)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
  expect(html).toBe(
    page(
      escaped,
      'runtime/',
      '&lt;Rates&gt; &amp; &quot;quotes&quot;',
      '&lt;Description&gt; &amp; &quot;quotes&#39;&quot;',
    ),
  );
});

it('overrides both runtime references while preserving every packaged file', () => {
  const input = folderInput();
  const original = embedFolder(input);
  const result = embedFolder({ ...input, runtimeBase: 'https://cdn.example/runtime-hash' });
  expect(result).toEqual({
    ...original,
    files: [
      {
        path: 'rates/index.html',
        contents: page(JSON.stringify(input.document), 'https://cdn.example/runtime-hash/'),
      },
      ...original.files.slice(1),
    ],
  });
});

it('uses the live table height for the iframe and the static height for its image', () => {
  const input = folderInput();
  const folder = embedFolder(input);
  expect(
    embedSnippets(input.slug, input.document.title, embedHeight(input.document, 243.25)).iframe,
  ).toBe(
    '<iframe src="https://YOUR-SITE/rates/index.html" title="Rates" width="100%" height="244" style="border:0"></iframe>',
  );
  expect(folder.files.find((file) => file.path === 'rates/index.html')?.contents).toContain(
    'width="640" height="397"',
  );
});

it('uses the site address and measured height in escaped snippets', () => {
  const input = folderInput();
  input.document.title = 'Rates < "2025"';
  input.fallback.height = 518.25;
  const expected = {
    responsive:
      '<div data-openstudio="https://example.com/charts/rates/" title="Rates &lt; &quot;2025&quot;"></div>\n<script async src="https://example.com/charts/rates/embed.js"></script>',
    iframe:
      '<iframe src="https://example.com/charts/rates/index.html" title="Rates &lt; &quot;2025&quot;" width="100%" height="519" style="border:0"></iframe>',
  };
  expect(
    embedSnippets(
      input.slug,
      input.document.title,
      input.fallback.height,
      ' https://example.com/charts/// ',
    ),
  ).toEqual(expected);
});

it('refuses an enabled data link without its CSV', () => {
  const input = folderInput();
  input.document.getTheData = true;
  expect(() => embedFolder(input)).toThrow(
    new Error('Get the data is on for "rates" but no CSV was given.'),
  );
});

it('overrides every local asset reference and CSP while preserving the packaged bytes', () => {
  const input = folderInput();
  input.fallback.height = 397.2;
  const original = embedFolder(input);
  const policy =
    "script-src https://editor.example/embed/runtime/; object-src 'none'; base-uri 'none'";
  const result = embedFolder({
    ...input,
    contentSecurityPolicy: policy,
    assetURL: (path) => `blob:${path}`,
  });
  const expectedPage = page(JSON.stringify(input.document))
    .replace(
      '<title>',
      '<meta http-equiv="Content-Security-Policy" content="script-src https://editor.example/embed/runtime/; object-src &#39;none&#39;; base-uri &#39;none&#39;">\n<title>',
    )
    .replace('href="runtime/openchart.css"', 'href="blob:runtime/openchart.css"')
    .replace('href="fonts/fonts.css"', 'href="blob:fonts/fonts.css"')
    .replace('src="fallback.png"', 'src="blob:fallback.png"')
    .replace('height="397"', 'height="398"');
  expect(result).toEqual({
    ...original,
    files: original.files.map((file) =>
      file.path === 'rates/index.html'
        ? { ...file, contents: expectedPage }
        : file.path === 'rates/fonts/fonts.css'
          ? {
              ...file,
              contents:
                '@font-face { font-family: "Inter"; font-weight: 100 900; font-style: normal; src: url("blob:fonts/font-1.woff2") format("woff2"); font-display: swap; }',
            }
          : file,
    ),
  });
});

it('uses the supplied CSV asset URL in the page and keeps the CSV bytes', () => {
  const input = folderInput();
  input.document.getTheData = true;
  input.csv = 'Year,Rate\n2025,2';
  const calls: [string, string | Uint8Array][] = [];
  const result = embedFolder({
    ...input,
    assetURL: (path, contents) => {
      calls.push([path, contents]);
      return `blob:${path}`;
    },
  });
  expect(calls.filter(([path]) => path === 'data.csv')).toEqual([['data.csv', input.csv]]);
  expect(result.files[0].contents).toContain(
    '<link rel="alternate" type="text/csv" href="blob:data.csv">',
  );
  expect(result.files.at(-1)).toEqual({ path: 'rates/data.csv', contents: input.csv });
});

it('reads entry and stylesheet paths from the manifest and refuses a missing stylesheet', () => {
  const input = folderInput();
  input.entry = 'runtime/entry-custom.js';
  input.styles = 'runtime/theme-custom.css';
  input.runtimeFiles = [
    { path: 'entry-custom.js', bytes: new Uint8Array([1]) },
    { path: 'theme-custom.css', bytes: new Uint8Array([2]) },
  ];
  const result = embedFolder(input);
  expect(result.files[0]).toEqual({
    path: 'rates/index.html',
    contents: page(JSON.stringify(input.document))
      .replace('runtime/runtime.js', 'runtime/entry-custom.js')
      .replace('runtime/openchart.css', 'runtime/theme-custom.css'),
  });
  input.runtimeFiles.pop();
  expect(() => embedFolder({ ...input, assetURL: () => 'blob:missing' })).toThrow(
    new Error('Missing runtime/theme-custom.css in runtime files.'),
  );
});

it('describes the published comparison without scripts and leaves room for controls', () => {
  const input = folderInput();
  const sequence = springSequence();
  if (!sequence.annotations) throw Error('Missing notes');
  Object.assign(sequence.annotations[1], { text: 'April <low>' });
  input.document = embedDocument({ ...monthlyRates(), sequence }, { runtime: 'test', width: 640 });
  const { files } = embedFolder(input);
  const snippets = embedSnippets(
    input.slug,
    input.document.title,
    embedHeight(input.document, 397),
  );
  const html = String(files[0].contents);
  expect(html.match(/<li>.*?<\/li>/g)).toEqual([
    '<li>0 s · Intro · All lines · Full chart</li>',
    '<li>3 s · Mark spring · All lines · Spring</li>',
    '<li>5 s · Only North · North · Y axis 41.2 to 58.8 · Spring</li>',
    '<li>7 s · Zoom to spring · North · 2024-03-01 to 2024-06-01 · Y axis 41.2 to 58.8 · Spring · April &lt;low&gt;</li>',
    '<li>10 s · Return to chart · All lines · Full chart</li>',
  ]);
  expect(snippets.iframe).toContain('height="621"');
});

it('names a fallback excerpt before the full description without relabelling the live table', () => {
  const input = folderInput();
  input.fallback.excerpt = 'First 5 of 450 rows. No totals.';
  expect(embedFolder(input).files[0].contents).toBe(
    page(
      JSON.stringify(input.document),
      'runtime/',
      'Rates',
      'First 5 of 450 rows. No totals. Yearly rates',
    ),
  );
});
