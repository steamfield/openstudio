import { expect, it, onTestFinished, vi } from 'vitest';
import mediumUrl from '../assets/fonts/IBMPlexMono-Medium.woff2?url';
import { RENDERED_DOWNLOAD } from '../test/document-menu';
import { ttfBytes, woff2Bytes } from '../test/fonts';
import { BUNDLED_CHART_FAMILIES, registerFonts } from './fonts';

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
  expect(BUNDLED_CHART_FAMILIES).toEqual(['Inter Variable', 'Inter', 'Source Serif 4']);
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
