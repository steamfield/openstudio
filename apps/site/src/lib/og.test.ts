// @vitest-environment node
import { readFileSync } from 'node:fs';
import satori from 'satori';
import { describe, expect, it } from 'vitest';
import { clip, ogCard, ogFonts } from './og';

describe('social cards', () => {
  it('clips long text on a word boundary', () => {
    expect(clip('short', 10)).toBe('short');
    expect(clip('one two three four', 12)).toBe('one two…');
  });

  it('renders the title and site name with the bundled fonts', async () => {
    const card = ogCard({ title: 'Installation', description: 'Install it.', siteName: 'Acme' });
    const svg = await satori(card as never, { width: 1200, height: 630, fonts: await ogFonts() });
    expect(svg).toMatch(/^<svg[^>]+width="1200"[^>]+height="630"/);
    expect(svg).toContain('<path');
  });

  it("draws the site header's OpenStudio mark: the same shapes in the light theme's colors", () => {
    type Shape = { type: string; props: Record<string, unknown> };
    const findSvg = (node: unknown): Shape | undefined => {
      if (!node || typeof node !== 'object') return undefined;
      if (Array.isArray(node)) return node.map(findSvg).find(Boolean);
      const shape = node as Shape;
      return shape.type === 'svg' ? shape : findSvg(shape.props?.children);
    };
    const mark = findSvg(ogCard({ title: 'T', description: 'D', siteName: 'OpenStudio' }));
    const drawn = ((mark?.props.children ?? []) as Shape[]).map(({ type, props }) => ({
      type,
      ...Object.fromEntries(Object.entries(props).map(([key, value]) => [key, String(value)])),
    }));

    const css = readFileSync(new URL('../styles/global.css', import.meta.url), 'utf8');
    const lightTheme = css.slice(css.indexOf('@theme static'), css.indexOf('@layer base'));
    const color = (fill: string) => {
      if (fill === 'currentColor') return lightTheme.match(/--color-ink: (#[0-9a-f]+);/)?.[1];
      const token = fill.match(/^var\((--[\w-]+)\)$/)?.[1];
      return lightTheme.match(new RegExp(`${token}: (#[0-9a-f]+);`))?.[1];
    };
    const astro = readFileSync(new URL('../layouts/BrandMark.astro', import.meta.url), 'utf8');
    const expected = [...astro.matchAll(/<(path|circle) ([^>]*)><\/\1>/g)].map(
      ([, type = '', attrs = '']) => {
        const fields = Object.fromEntries(
          [...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]),
        );
        return { type, ...fields, fill: color(fields.fill ?? '') };
      },
    );

    expect(expected).toHaveLength(5);
    expect(drawn).toEqual(expected);
  });
});
