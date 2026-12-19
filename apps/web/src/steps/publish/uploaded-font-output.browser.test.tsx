import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { requiredTheme } from '@openstudio/core/test/fixtures/built-in-theme';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { encodeFontData } from '@openstudio/core/theme/files';
import mediumURL from '@openstudio/fonts/files/IBMPlexMono-Medium.woff2?url';
import regularURL from '@openstudio/fonts/files/IBMPlexMono-Regular.woff2?url';
// IBM Plex Mono SemiBold: IBM/plex packages/plex-mono/fonts/complete/woff2 (SIL OFL; public/IBMPlexMono-LICENSE.txt).
import semiboldURL from '@openstudio/fonts/files/IBMPlexMono-SemiBold.woff2?url';
import interURL from '@openstudio/fonts/files/InterVariable.woff2?url';
import playfairURL from '@openstudio/fonts/files/PlayfairDisplay-Variable.woff2?url';
import schibstedURL from '@openstudio/fonts/files/SchibstedGrotesk-Variable.woff2?url';
import serifURL from '@openstudio/fonts/files/SourceSerif4-Variable.woff2?url';
import { strFromU8, unzipSync } from 'fflate';
import { expect, onTestFinished, test, vi } from 'vitest';
import { openThemeStore } from '../../store/open-theme-store';
import {
  captureProjectDownload,
  captureProjectDownloadBytes,
  documentTrigger,
  RENDERED_DOWNLOAD,
  renameDocument,
  SAMPLE_TITLE,
} from '../../test/document-menu';
import { woff2Bytes } from '../../test/fonts';
import { renderStudio } from '../../test/studio';
import { announceThemeChange } from '../../themes/theme-events';
import { importTheme, planThemeImport, readThemeFile } from '../../themes/theme-library';

async function fixture(family = 'Herald Sans') {
  const bytes = await woff2Bytes();
  const medium = new Uint8Array(await (await fetch(mediumURL)).arrayBuffer());
  const semibold = new Uint8Array(await (await fetch(semiboldURL)).arrayBuffer());
  const theme = await readThemeFile(
    new TextEncoder().encode(
      JSON.stringify({
        format: 'openstudio-theme',
        version: 1,
        id: 'herald',
        name: 'Herald',
        config: {
          fonts: { family: `"${family}", Inter, sans-serif` },
          chrome: { title: { fontWeight: 400 } },
        },
        fonts: [
          { family, weight: '400', style: 'normal', assetId: 'file', data: encodeFontData(bytes) },
          {
            family,
            weight: '500',
            style: 'normal',
            assetId: 'medium',
            data: encodeFontData(medium),
          },
          {
            family,
            weight: '600',
            style: 'normal',
            assetId: 'semibold',
            data: encodeFontData(semibold),
          },
        ],
        footer: { attribution: true },
      }),
    ),
  );
  return {
    bytes,
    medium,
    semibold,
    theme,
    project: withTheme(newProject(structuredClone(revenueSpec)), theme),
  };
}
function faces(css: string) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return [...sheet.cssRules]
    .filter((rule) => rule instanceof CSSFontFaceRule)
    .map((rule) => ({
      family: rule.style.getPropertyValue('font-family').replace(/^["']|["']$/g, ''),
      weight: rule.style.getPropertyValue('font-weight'),
      style: rule.style.getPropertyValue('font-style'),
      src: rule.style.getPropertyValue('src'),
    }))
    .sort((a, b) =>
      `${a.family}:${a.weight}:${a.style}`.localeCompare(`${b.family}:${b.weight}:${b.style}`),
    );
}
const face = (family: string, weight: string, src: string) => ({
  family,
  weight,
  style: 'normal',
  src: `url("${src}") format("woff2")`,
});
const loadedHerald = () =>
  [...document.fonts]
    .filter((font) => font.family === 'Herald Sans')
    .map((font) => ({ family: font.family, status: font.status, weight: font.weight }));
const expectedHerald = ['400', '500', '600'].map((weight) => ({
  family: 'Herald Sans',
  status: 'loaded',
  weight,
}));

test('SVG embeds uploaded font bytes while a Clarity export has no uploaded face', async () => {
  const { bytes, medium, semibold, theme, project } = await fixture();
  const studio = await renderStudio({
    hash: '#/publish',
    project,
    themes: { stored: [theme], assets: [bytes, medium, semibold] },
  });
  const warn = vi.spyOn(console, 'warn');
  onTestFinished(() => warn.mockRestore());
  await studio
    .getByRole('radiogroup', { name: 'Format', exact: true })
    .getByText('SVG', { exact: true })
    .click();
  const files = captureProjectDownload();
  await studio.getByRole('button', { name: 'Export image', exact: true }).click();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['amazon-pulls-away-from-its-peers.svg']);
  const svg = new DOMParser().parseFromString(await files[0].text, 'image/svg+xml');
  const css = [...svg.querySelectorAll('style')].map((style) => style.textContent).join('\n');
  expect(faces(css)).toEqual([
    face('Herald Sans', '400', `data:font/woff2;base64,${encodeFontData(bytes)}`),
    face('Herald Sans', '500', `data:font/woff2;base64,${encodeFontData(medium)}`),
    face('Herald Sans', '600', `data:font/woff2;base64,${encodeFontData(semibold)}`),
  ]);
  expect(warn.mock.calls.filter((args) => /could not embed/i.test(String(args[0])))).toEqual([]);
  await studio.getByRole('link', { name: 'Visualize', exact: true }).click();
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  await studio.getByRole('row', { name: /Clarity/ }).click();
  await studio.getByRole('link', { name: /^Publish\b/ }).click();
  await studio.getByRole('button', { name: 'Export image', exact: true }).click();
  await expect
    .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
    .toEqual(['amazon-pulls-away-from-its-peers.svg', 'amazon-pulls-away-from-its-peers.svg']);
  expect(await files[1].text).not.toContain('Herald Sans');
});

test.each([
  {
    id: 'herald',
    theme: null,
    faces: [
      face('Herald Sans', '400', 'font-2.woff2'),
      face('Herald Sans', '500', 'font-3.woff2'),
      face('Herald Sans', '600', 'font-4.woff2'),
      face('Inter', '100 900', 'font-1.woff2'),
    ],
    files: {
      'font-1.woff2': interURL,
      'font-2.woff2': regularURL,
      'font-3.woff2': mediumURL,
      'font-4.woff2': semiboldURL,
    },
  },
  {
    id: 'broadsheet',
    theme: requiredTheme('broadsheet'),
    faces: [
      face('Inter', '100 900', 'font-1.woff2'),
      face('Source Serif 4', '200 900', 'font-2.woff2'),
    ],
    files: { 'font-1.woff2': interURL, 'font-2.woff2': serifURL },
  },
  {
    id: 'a Playfair Display theme',
    theme: {
      ...requiredTheme('broadsheet'),
      id: 'playfair',
      name: 'Playfair',
      config: {
        ...requiredTheme('broadsheet').config,
        fonts: {
          ...requiredTheme('broadsheet').config.fonts,
          family: '"Playfair Display", Georgia, serif',
        },
      },
    },
    faces: [
      face('Inter', '100 900', 'font-1.woff2'),
      face('Playfair Display', '400 900', 'font-2.woff2'),
    ],
    files: { 'font-1.woff2': interURL, 'font-2.woff2': playfairURL },
  },
  {
    id: 'a theme with its own Roboto faces, which replace the bundled Roboto',
    family: 'Roboto',
    theme: null,
    faces: [
      face('Inter', '100 900', 'font-1.woff2'),
      face('Roboto', '400', 'font-2.woff2'),
      face('Roboto', '500', 'font-3.woff2'),
      face('Roboto', '600', 'font-4.woff2'),
    ],
    files: {
      'font-1.woff2': interURL,
      'font-2.woff2': regularURL,
      'font-3.woff2': mediumURL,
      'font-4.woff2': semiboldURL,
    },
  },
  {
    id: 'clarity',
    theme: requiredTheme('clarity'),
    faces: [
      face('Inter', '100 900', 'font-1.woff2'),
      face('Schibsted Grotesk Variable', '400 900', 'font-2.woff2'),
    ],
    files: { 'font-1.woff2': interURL, 'font-2.woff2': schibstedURL },
  },
])(
  'Download embed includes exactly the required bundled and uploaded faces for $id',
  async (row) => {
    const { bytes, medium, semibold, theme, project } = await fixture(
      'family' in row ? row.family : undefined,
    );
    const studio = await renderStudio({
      hash: '#/publish',
      project: withTheme(project, row.theme ?? theme),
      themes: { stored: [theme], assets: [bytes, medium, semibold] },
    });
    const files = captureProjectDownloadBytes();
    await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
    await studio.getByRole('button', { name: 'Download embed', exact: true }).click();
    await expect
      .poll(() => files.map(({ name }) => name), RENDERED_DOWNLOAD)
      .toEqual(['amazon-pulls-away-from-its-peers.zip']);
    const archive = unzipSync(await files[0].bytes);
    const base = 'amazon-pulls-away-from-its-peers/fonts/';
    expect(faces(strFromU8(archive[`${base}fonts.css`]))).toEqual(row.faces);
    const expectedFiles = Object.fromEntries(
      await Promise.all(
        Object.entries(row.files).map(async ([name, url]) => [
          name,
          new Uint8Array(await (await fetch(url)).arrayBuffer()),
        ]),
      ),
    );
    expect(
      Object.fromEntries(
        Object.entries(archive)
          .filter(([path]) => path.startsWith(base) && path.endsWith('.woff2'))
          .map(([path, bytes]) => [path.slice(base.length), bytes]),
      ),
    ).toEqual(expectedFiles);
  },
);

test('Test locally serves the uploaded font in its font stylesheet', async () => {
  const { bytes, medium, semibold, theme, project } = await fixture();
  const studio = await renderStudio({
    hash: '#/publish',
    project,
    themes: { stored: [theme], assets: [bytes, medium, semibold] },
  });
  const tabs: Window[] = [];
  const realOpen = window.open.bind(window);
  const open = vi.spyOn(window, 'open').mockImplementation((...args) => {
    const tab = realOpen(...args);
    if (tab) tabs.push(tab);
    return tab;
  });
  onTestFinished(() => {
    for (const tab of tabs) tab.close();
    open.mockRestore();
  });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await studio.getByRole('button', { name: 'Test locally', exact: true }).click();
  await expect.poll(() => tabs[0]?.location.protocol, RENDERED_DOWNLOAD).toBe('blob:');
  await expect.poll(() => tabs[0]?.document.readyState, RENDERED_DOWNLOAD).toBe('complete');
  const fontSheet = [...tabs[0].document.styleSheets].find((sheet) =>
    faces([...sheet.cssRules].map((rule) => rule.cssText).join('\n')).some(
      (font) => font.family === 'Herald Sans',
    ),
  );
  if (!fontSheet?.href) throw new Error('Local preview is missing its font stylesheet.');
  const localFaces = faces(await (await fetch(fontSheet.href)).text());
  const expected = [
    face('Herald Sans', '400', ''),
    face('Herald Sans', '500', ''),
    face('Herald Sans', '600', ''),
    face('Inter', '100 900', ''),
  ];
  expect(localFaces.map(({ src: _src, ...font }) => font)).toEqual(
    expected.map(({ src: _src, ...font }) => font),
  );
  expect(
    await Promise.all(
      localFaces.map(async (font) => {
        const url = /url\("([^"]+)"\)/.exec(font.src)?.[1];
        if (!url) throw new Error('Font face has no file URL');
        return {
          family: font.family,
          weight: font.weight,
          bytes: new Uint8Array(await (await fetch(url)).arrayBuffer()),
        };
      }),
    ),
  ).toEqual([
    { family: 'Herald Sans', weight: '400', bytes },
    { family: 'Herald Sans', weight: '500', bytes: medium },
    { family: 'Herald Sans', weight: '600', bytes: semibold },
    {
      family: 'Inter',
      weight: '100 900',
      bytes: new Uint8Array(await (await fetch(interURL)).arrayBuffer()),
    },
  ]);
});

test('Publish lists unresolved families without a ref, updates after a theme event and clears on Clarity', async () => {
  const { theme } = await fixture('Gone Sans');
  const project = newProject({
    ...revenueSpec,
    theme: {
      fonts: { family: 'Gone Sans, Inter, sans-serif' },
      chrome: { source: { fontFamily: 'Georgia, serif' } },
    },
  });
  const studio = await renderStudio({ hash: '#/publish', project });
  const aside = studio.getByRole('complementary');
  const notice = (family: string) =>
    aside.getByText(`Exports use a fallback font: “${family}” is not available to the export.`, {
      exact: true,
    });
  await expect.element(notice('Gone Sans')).toBeVisible();
  await expect.element(notice('Georgia')).toBeVisible();
  expect(aside.getByRole('alert').elements()).toEqual([]);
  const { themes } = await openThemeStore();
  const plan = await planThemeImport(themes, theme);
  if (plan.kind !== 'add') throw new Error('Expected an add plan');
  await importTheme(themes, plan, 'add');
  announceThemeChange({ type: 'themeChanged', id: theme.id });
  await expect.element(notice('Gone Sans')).not.toBeInTheDocument();
  await expect.element(notice('Georgia')).toBeVisible();
  await studio.getByRole('link', { name: 'Visualize', exact: true }).click();
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  await studio.getByRole('row', { name: /Clarity/ }).click();
  await studio.getByRole('link', { name: /^Publish\b/ }).click();
  await expect.element(notice('Georgia')).not.toBeInTheDocument();
  await expect.element(notice('Gone Sans')).not.toBeInTheDocument();
});

test('the canvas loads an uploaded face and releases it when leaving the chart', async () => {
  const { bytes, medium, semibold, theme, project } = await fixture();
  const studio = await renderStudio({
    project,
    themes: { stored: [theme], assets: [bytes, medium, semibold] },
  });
  const loaded = () =>
    [...document.fonts]
      .filter((face) => face.family === 'Herald Sans')
      .map((face) => ({ family: face.family, status: face.status, weight: face.weight }));
  await expect.poll(loaded, RENDERED_DOWNLOAD).toEqual([
    { family: 'Herald Sans', status: 'loaded', weight: '400' },
    { family: 'Herald Sans', status: 'loaded', weight: '500' },
    { family: 'Herald Sans', status: 'loaded', weight: '600' },
  ]);
  const title = studio
    .getByRole('region', { name: 'Chart preview' })
    .getByText(SAMPLE_TITLE, { exact: true });
  await expect
    .poll(
      async () => getComputedStyle(await title.findElement()).fontFamily.split(',')[0],
      RENDERED_DOWNLOAD,
    )
    .toBe('"Herald Sans"');
  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'Back to all charts', exact: true }).click();
  await expect.poll(loaded, RENDERED_DOWNLOAD).toEqual([]);
});

test('Broadsheet has no fallback-font notice in Publish', async () => {
  const project = withTheme(newProject(structuredClone(revenueSpec)), requiredTheme('broadsheet'));
  const studio = await renderStudio({ hash: '#/publish', project });
  await expect
    .element(studio.getByRole('button', { name: 'Export image', exact: true }))
    .toBeEnabled();
  expect(
    studio
      .getByRole('complementary')
      .getByText(/^Exports use a fallback font:/)
      .elements(),
  ).toEqual([]);
});

test('title edits keep every Herald face loaded throughout the edit', async () => {
  const { bytes, medium, semibold, theme, project } = await fixture();
  const studio = await renderStudio({
    project,
    themes: { stored: [theme], assets: [bytes, medium, semibold] },
  });
  await expect.poll(loadedHerald, RENDERED_DOWNLOAD).toEqual(expectedHerald);
  // If an edit starts resolving themes again, the browser now refuses that read.
  const getAll = IDBObjectStore.prototype.getAll;
  const reads = vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    if (this.name === 'themes')
      throw new DOMException('No theme reads during title edits', 'UnknownError');
    return getAll.apply(this, args);
  });
  onTestFinished(() => reads.mockRestore());
  const snapshots = new Set([JSON.stringify(loadedHerald())]);
  const remove = document.fonts.delete.bind(document.fonts);
  const deletion = vi.spyOn(document.fonts, 'delete').mockImplementation((font) => {
    const result = remove(font);
    snapshots.add(JSON.stringify(loadedHerald()));
    return result;
  });
  onTestFinished(() => deletion.mockRestore());
  await renameDocument(studio, 'An edited Herald title');
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Chart preview' })
        .getByText('An edited Herald title', { exact: true }),
    )
    .toBeVisible();
  await expect.poll(loadedHerald, RENDERED_DOWNLOAD).toEqual(expectedHerald);
  expect([...snapshots].map((text) => JSON.parse(text))).toEqual([expectedHerald]);
});

test('switching Herald to Clarity releases all uploaded faces while the chart stays open', async () => {
  const { bytes, medium, semibold, theme, project } = await fixture();
  const studio = await renderStudio({
    project,
    themes: { stored: [theme], assets: [bytes, medium, semibold] },
  });
  await expect.poll(loadedHerald, RENDERED_DOWNLOAD).toEqual(expectedHerald);
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  await studio.getByRole('row', { name: 'Clarity', exact: true }).click();
  await expect.poll(loadedHerald, RENDERED_DOWNLOAD).toEqual([]);
  await expect
    .element(studio.getByRole('row', { name: 'Clarity In use', exact: true }))
    .toBeVisible();
  const title = studio
    .getByRole('region', { name: 'Chart preview' })
    .getByText(SAMPLE_TITLE, { exact: true });
  await expect
    .poll(
      async () => getComputedStyle(await title.findElement()).fontFamily.split(',')[0],
      RENDERED_DOWNLOAD,
    )
    .toBe('"Schibsted Grotesk Variable"');
});

test('Publish measures a table and iframe with uploaded theme fonts', async () => {
  const { bytes, medium, semibold, theme } = await fixture();
  const project = withTheme(
    newProject(
      tableSpec(
        [
          { Name: 'Alpha', Value: 10 },
          { Name: 'Beta', Value: 20 },
        ],
        { search: false, chrome: { title: 'First page' } },
      ),
    ),
    theme,
  );
  const warn = vi.spyOn(console, 'warn');
  onTestFinished(() => warn.mockRestore());
  const studio = await renderStudio({
    hash: '#/publish',
    project,
    themes: { stored: [theme], assets: [bytes, medium, semibold] },
  });
  await expect
    .element(studio.getByRole('button', { name: 'Export image', exact: true }))
    .toBeEnabled();
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await studio
    .getByRole('radiogroup', { name: 'Code', exact: true })
    .getByText('Iframe', { exact: true })
    .click();
  await expect.element(studio.getByText(/An iframe keeps its height of/)).toBeVisible();
  expect(warn.mock.calls.filter((args) => /could not embed/i.test(String(args[0])))).toEqual([]);
});
