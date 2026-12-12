/** The image mount exports geometry measured in a face registered after drawing. */
import '@opendata-ai/openchart-core/styles.css';
import { DEFAULT_IMAGE_OPTIONS } from '@openstudio/core/export-options';
import { bundledFaceUrl, fontSpec, loadLateFace } from '@openstudio/mount/test/fonts';
import { expect, test } from 'vitest';
import { withImage } from './image-export';

test('image export remeasures a bundled face registered after its first draw', async () => {
  const family = 'Late image face';
  const spec = fontSpec('bar', family);
  const options = { ...DEFAULT_IMAGE_OPTIONS, width: 320 };
  const signal = new AbortController().signal;
  const render = { darkMode: 'off' as const };
  await withImage(spec, options, 320, signal, render, async (mounted) => {
    const fallback = mounted.layout?.chrome;
    await loadLateFace(family);
    const expected = await withImage(
      spec,
      options,
      320,
      signal,
      render,
      (fresh) => fresh.layout?.chrome,
    );
    expect(expected).not.toEqual(fallback);
    await expect.poll(() => mounted.layout?.chrome).toEqual(expected);
    const bytes = await fetch(bundledFaceUrl).then((response) => response.arrayBuffer());
    const fonts = [{ family, data: bytes }];
    const exported = await mounted.export({ fonts, format: 'svg', scale: 1 });
    const freshExport = await withImage(spec, options, 320, signal, render, (fresh) =>
      fresh.export({ fonts, format: 'svg', scale: 1 }),
    );
    if (typeof exported !== 'string' || typeof freshExport !== 'string')
      throw new Error('Expected SVG exports.');
    // OpenChart allocates a fresh clip id per renderer; keep every other byte.
    expect(exported.replace(/oc-clip-\d+/g, 'oc-clip')).toEqual(
      freshExport.replace(/oc-clip-\d+/g, 'oc-clip'),
    );
  });
});
