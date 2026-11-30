import { expect, it } from 'vitest';
import { embedDocument, readEmbedDocument } from './embed-document';
import { DEFAULT_EMBED_WIDTH, type EmbedFolderInput, embedFolder } from './embed-folder';
import { newProject } from './project';

function folderInput(): EmbedFolderInput {
  return {
    slug: 'rates',
    document: embedDocument(
      newProject({
        type: 'table',
        chrome: { title: 'Rates' },
        a11y: { description: 'Yearly rates' },
        data: [{ Year: 2025, Rate: 2 }],
        columns: [{ key: 'Year' }, { key: 'Rate' }],
      }),
      { runtime: 'hash', width: DEFAULT_EMBED_WIDTH },
    ),
    runtimeFiles: [
      { path: 'runtime.js', bytes: new Uint8Array([1]) },
      { path: 'chunks/table-abc.js', bytes: new Uint8Array([2]) },
      { path: 'openchart.css', bytes: new Uint8Array([3]) },
    ],
    loader: new Uint8Array([4]),
    fonts: [{ family: 'Inter', weight: '100 900', style: 'normal', bytes: new Uint8Array([5]) }],
    fallback: { bytes: new Uint8Array([6]), width: 640, height: 397 },
  };
}

function page(json: string, base = 'runtime/', title = 'Rates', alt = 'Yearly rates'): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="${base}openchart.css">
<link rel="stylesheet" href="fonts/fonts.css">
</head>
<body>
<!-- Serve this page over HTTP to load the chart runtime. -->
<div id="openstudio-embed"><img src="fallback.png" alt="${alt}" width="640" height="397"></div>
<script type="application/json" id="openstudio-chart">${json}</script>
<script type="module" src="${base}runtime.js"></script>
</body>
</html>`;
}

it.each([
  false,
  true,
])('builds the exact folder contents with Get the data set to %s', (getTheData) => {
  const input = folderInput();
  input.document.getTheData = getTheData;
  input.csv = 'Year,Rate\n2025,2';
  const before = structuredClone(input);
  expect(embedFolder(input)).toEqual({
    files: [
      { path: 'rates/index.html', contents: page(JSON.stringify(input.document)) },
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
    snippets: {
      responsive:
        '<div data-openstudio="https://YOUR-SITE/rates/" title="Rates"></div>\n<script async src="https://YOUR-SITE/rates/embed.js"></script>',
      iframe:
        '<iframe src="https://YOUR-SITE/rates/index.html" title="Rates" width="100%" height="397" style="border:0"></iframe>',
    },
  });
  expect(input).toEqual(before);
});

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

it('uses the site address and measured fallback height in escaped snippets', () => {
  const input = folderInput();
  input.document.title = 'Rates < "2025"';
  input.fallback.height = 519;
  expect(
    embedFolder({ ...input, siteAddress: ' https://example.com/charts/// ' }).snippets,
  ).toEqual({
    responsive:
      '<div data-openstudio="https://example.com/charts/rates/" title="Rates &lt; &quot;2025&quot;"></div>\n<script async src="https://example.com/charts/rates/embed.js"></script>',
    iframe:
      '<iframe src="https://example.com/charts/rates/index.html" title="Rates &lt; &quot;2025&quot;" width="100%" height="519" style="border:0"></iframe>',
  });
});

it('refuses an enabled data link without its CSV', () => {
  const input = folderInput();
  input.document.getTheData = true;
  expect(() => embedFolder(input)).toThrow(
    new Error('Get the data is on for "rates" but no CSV was given.'),
  );
});
