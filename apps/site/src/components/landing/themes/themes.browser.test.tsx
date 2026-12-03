/**
 * The themes section's faces in Chromium, loaded the way the page loads them
 * (by importing theme-fonts.ts, which Themes.astro does). Each render names its
 * theme's face first (themes.test.ts), so each face here must load from the
 * site's own files; a face that fails or is never declared would leave the
 * browser drawing that render in a fallback it was not laid out in.
 */
import { describe, expect, it } from 'vitest';
import { THEME_FACES } from './theme-fonts';

/** The families of the page's font faces that have loaded, unquoted. */
function loadedFamilies(): string[] {
  return [...document.fonts]
    .filter((face) => face.status === 'loaded')
    .map((face) => face.family.replaceAll('"', ''));
}

describe('the theme faces', () => {
  it('loads each render’s first family from the site’s own files', async () => {
    const faces = Object.values(THEME_FACES);
    await Promise.all(faces.map((family) => document.fonts.load(`16px "${family}"`)));

    expect(faces.map((family) => document.fonts.check(`16px "${family}"`))).toEqual(
      faces.map(() => true),
    );
    expect(new Set(loadedFamilies())).toEqual(new Set(faces));
  });
});
