import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { builtInTheme } from '@openstudio/core/theme/built-in';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import { encodeFontData } from '@openstudio/core/theme/files';
import { strFromU8, unzipSync } from 'fflate';
import { expect, onTestFinished, test, vi } from 'vitest';
import mediumURL from '../../assets/fonts/IBMPlexMono-Medium.woff2?url';
import { openThemeStore } from '../../store/open-theme-store';
import {
  captureProjectDownload,
  captureProjectDownloadBytes,
  documentTrigger,
  RENDERED_DOWNLOAD,
  SAMPLE_TITLE,
} from '../../test/document-menu';
import { woff2Bytes } from '../../test/fonts';
import { renderStudio } from '../../test/studio';
import { announceThemeChange } from '../../themes/theme-events';
import { importTheme, planThemeImport, readThemeFile } from '../../themes/theme-library';

async function fixture(family = 'Herald Sans') {
  const bytes = await woff2Bytes();
  const medium = new Uint8Array(await (await fetch(mediumURL)).arrayBuffer());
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
            data: encodeFontData(medium),
          },
        ],
        footer: { attribution: true },
      }),
    ),
  );
  return {
    bytes,
    medium,
    theme,
    project: withTheme(newProject(structuredClone(revenueSpec)), theme),
  };
}
function faces(css: string) {
  return [...css.matchAll(/font-family:\s*["']([^"']+)["']/g)].map((match) => match[1]);
}

test('SVG embeds uploaded font bytes while a Clarity export has no uploaded face', async () => {
  const { bytes, medium, theme, project } = await fixture();
  const studio = await renderStudio({
    hash: '#/publish',
    project,
    themes: { stored: [theme], assets: [bytes, medium] },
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
  expect(css).toContain("font-family: 'Herald Sans'");
  expect(css).toContain(`data:font/woff2;base64,${encodeFontData(bytes)}`);
  expect(warn.mock.calls.filter((args) => /could not embed/i.test(String(args[0])))).toEqual([]);
  await studio.getByRole('link', { name: 'Visualize', exact: true }).click();
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  await studio.getByRole('row', { name: /Clarity/ }).click();
  await studio.getByRole('link', { name: /^Publish\b/ }).click();
  await studio.getByRole('button', { name: 'Export image', exact: true }).click();
  await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(2);
  expect(await files[1].text).not.toContain('Herald Sans');
});

test.each([
  'herald',
  'broadsheet',
  'clarity',
])('Download embed includes exactly the required bundled and uploaded faces for %s', async (id) => {
  const { bytes, medium, theme, project } = await fixture();
  const builtin = builtInTheme(id);
  const chart = id === 'herald' ? project : withTheme(project, builtin ?? theme);
  const studio = await renderStudio({
    hash: '#/publish',
    project: chart,
    themes: { stored: [theme], assets: [bytes, medium] },
  });
  const files = captureProjectDownloadBytes();
  await studio.getByRole('button', { name: 'Download embed', exact: true }).click();
  await expect.poll(() => files.length, RENDERED_DOWNLOAD).toBe(1);
  const archive = unzipSync(await files[0].bytes);
  const base = 'amazon-pulls-away-from-its-peers/';
  const css = strFromU8(archive[`${base}fonts/fonts.css`]);
  expect(faces(css)).toEqual(
    id === 'herald'
      ? ['Inter', 'Herald Sans', 'Herald Sans', 'Herald Sans']
      : id === 'broadsheet'
        ? ['Inter', 'Source Serif 4']
        : ['Inter'],
  );
  if (id === 'herald') {
    expect(archive[`${base}fonts/font-2.woff2`]).toEqual(bytes);
    expect(archive[`${base}fonts/font-3.woff2`]).toEqual(medium);
    expect(archive[`${base}fonts/font-4.woff2`]).toEqual(medium);
  }
});

test('Test locally serves the uploaded font in its font stylesheet', async () => {
  const { bytes, medium, theme, project } = await fixture();
  const studio = await renderStudio({
    hash: '#/publish',
    project,
    themes: { stored: [theme], assets: [bytes, medium] },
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
  await studio.getByRole('button', { name: 'Test locally', exact: true }).click();
  await expect.poll(() => tabs[0]?.location.protocol, RENDERED_DOWNLOAD).toBe('blob:');
  await expect.poll(() => tabs[0]?.document.readyState, RENDERED_DOWNLOAD).toBe('complete');
  const link = tabs[0].document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')[1];
  expect(faces(await (await fetch(link.href)).text())).toEqual([
    'Inter',
    'Herald Sans',
    'Herald Sans',
    'Herald Sans',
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
  const { bytes, medium, theme, project } = await fixture();
  const studio = await renderStudio({
    project,
    themes: { stored: [theme], assets: [bytes, medium] },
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
