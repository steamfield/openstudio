import mediumUrl from '@openstudio/fonts/files/IBMPlexMono-Medium.woff2?url';
import { expect, it, onTestFinished, vi } from 'vitest';
import appCSS from '../styles/app.css?raw';
import tokenCSS from '../styles/tokens.css?raw';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { ttfBytes, woff2Bytes } from '../test/fonts';
import { BUNDLED_CHART_FAMILIES, BUNDLED_CHART_FONTS, registerFonts } from './fonts';

function faces() {
  return [...document.fonts]
    .filter((face) => face.family === 'Herald Sans')
    .map((face) => ({
      family: face.family,
      weight: face.weight,
      style: face.style,
      status: face.status,
    }));
}
it('loads real bytes, shares concurrent registrations, and retains the face until the last release', async () => {
  expect(BUNDLED_CHART_FAMILIES).toEqual([
    'Inter Variable',
    'Schibsted Grotesk Variable',
    'Inter',
    'Roboto',
    'Open Sans',
    'Source Sans 3',
    'Libre Franklin',
    'IBM Plex Sans',
    'Montserrat',
    'Roboto Condensed',
    'Source Serif 4',
    'Merriweather',
    'Lora',
    'Playfair Display',
  ]);
  const font = {
    family: 'Herald Sans',
    weight: '400',
    style: 'normal',
    bytes: await woff2Bytes(),
  } as const;
  const [first, second] = await Promise.all([
    registerFonts([font]),
    registerFonts([{ ...font, bytes: new Uint8Array(font.bytes) }]),
  ]);
  onTestFinished(() => {
    first.release();
    second.release();
  });
  await expect
    .poll(faces, RENDERED_DOWNLOAD)
    .toEqual([{ family: 'Herald Sans', weight: '400', style: 'normal', status: 'loaded' }]);
  first.release();
  first.release();
  expect(faces()).toEqual([
    { family: 'Herald Sans', weight: '400', style: 'normal', status: 'loaded' },
  ]);
  second.release();
  expect(faces()).toEqual([]);
});
it('keeps different font descriptors independent and releases only the owned faces', async () => {
  const bytes = await woff2Bytes();
  const first = await registerFonts([
    { family: 'Herald Sans', weight: '400', style: 'normal', bytes },
  ]);
  const second = await registerFonts([
    { family: 'Herald Sans', weight: '700', style: 'italic', bytes },
  ]);
  onTestFinished(() => {
    first.release();
    second.release();
  });
  expect(faces()).toEqual([
    { family: 'Herald Sans', weight: '400', style: 'normal', status: 'loaded' },
    { family: 'Herald Sans', weight: '700', style: 'italic', status: 'loaded' },
  ]);
  first.release();
  expect(faces()).toEqual([
    { family: 'Herald Sans', weight: '700', style: 'italic', status: 'loaded' },
  ]);
  second.release();
  expect(faces()).toEqual([]);
});
it('warns once for a failed face, resolves, removes it and can retry with good bytes', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  onTestFinished(() => warn.mockRestore());
  const font = {
    family: 'Herald Sans',
    weight: '400',
    style: 'normal',
    bytes: ttfBytes(),
  } as const;
  const [first, second] = await Promise.all([registerFonts([font]), registerFonts([font])]);
  onTestFinished(() => {
    first.release();
    second.release();
  });
  expect(faces()).toEqual([]);
  expect(warn.mock.calls).toEqual([['Could not load the font “Herald Sans”.', expect.anything()]]);
  const retry = await registerFonts([{ ...font, bytes: await woff2Bytes() }]);
  onTestFinished(() => retry.release());
  await expect
    .poll(faces, RENDERED_DOWNLOAD)
    .toEqual([{ family: 'Herald Sans', weight: '400', style: 'normal', status: 'loaded' }]);
  first.release();
  second.release();
  expect(faces()).toEqual([
    { family: 'Herald Sans', weight: '400', style: 'normal', status: 'loaded' },
  ]);
  retry.release();
  expect(faces()).toEqual([]);
});

it('retains different font bytes independently even when all descriptors match', async () => {
  const response = await fetch(mediumUrl);
  if (!response.ok) throw new Error(`Could not fetch medium font: HTTP ${response.status}.`);
  const font = {
    family: 'Herald Sans',
    weight: '400',
    style: 'normal',
    bytes: await woff2Bytes(),
  } as const;
  const [first, second] = await Promise.all([
    registerFonts([font]),
    registerFonts([{ ...font, bytes: new Uint8Array(await response.arrayBuffer()) }]),
  ]);
  onTestFinished(() => {
    first.release();
    second.release();
  });
  expect(faces()).toEqual([
    { family: 'Herald Sans', weight: '400', style: 'normal', status: 'loaded' },
    { family: 'Herald Sans', weight: '400', style: 'normal', status: 'loaded' },
  ]);
  first.release();
  expect(faces()).toEqual([
    { family: 'Herald Sans', weight: '400', style: 'normal', status: 'loaded' },
  ]);
  second.release();
  expect(faces()).toEqual([]);
});

it('every bundled chart font has a matching face in the app stylesheet and a shipped license', async () => {
  const file = (url: string) =>
    url
      .replace(/^url\("?|"?\).*$/g, '')
      .split('/')
      .pop();
  const families = new Set(BUNDLED_CHART_FAMILIES);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync((tokenCSS + appCSS).replace(/@import[^;]+;/g, ''));
  const declared = [...sheet.cssRules]
    .filter((rule) => rule instanceof CSSFontFaceRule)
    .map((rule) => ({
      family: rule.style.getPropertyValue('font-family').replace(/^"|"$/g, ''),
      weight: rule.style.getPropertyValue('font-weight'),
      file: file(rule.style.getPropertyValue('src')),
    }))
    .filter(({ family }) => families.has(family))
    .sort((a, b) => a.family.localeCompare(b.family));
  // The stylesheet names Inter by its "Inter Variable" alias only.
  const expected = Object.entries(BUNDLED_CHART_FONTS)
    .filter(([family]) => family !== 'Inter')
    .map(([family, face]) => ({ family, weight: face.weight, file: face.url.split('/').pop() }))
    .sort((a, b) => a.family.localeCompare(b.family));
  expect(declared).toEqual(expected);
  const licenses = await Promise.all(
    [...new Set(Object.values(BUNDLED_CHART_FONTS).map(({ url }) => url))].map(async (url) => {
      const name = (url.split('/').pop() ?? '').replace(/-?Variable\.woff2$/, '');
      const response = await fetch(`/${name}-LICENSE.txt`);
      return {
        name,
        ofl: response.ok && (await response.text()).includes('SIL Open Font License'),
      };
    }),
  );
  expect(licenses.filter(({ ofl }) => !ofl)).toEqual([]);
  expect(licenses).toHaveLength(13);
});
