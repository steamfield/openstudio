import { builtInTheme } from '@openstudio/core/theme/built-in';
import ibmPlexSansURL from '@openstudio/fonts/files/IBMPlexSans-Variable.woff2?url';
import interURL from '@openstudio/fonts/files/InterVariable.woff2?url';
import libreFranklinURL from '@openstudio/fonts/files/LibreFranklin-Variable.woff2?url';
import loraURL from '@openstudio/fonts/files/Lora-Variable.woff2?url';
import merriweatherURL from '@openstudio/fonts/files/Merriweather-Variable.woff2?url';
import montserratURL from '@openstudio/fonts/files/Montserrat-Variable.woff2?url';
import openSansURL from '@openstudio/fonts/files/OpenSans-Variable.woff2?url';
import playfairDisplayURL from '@openstudio/fonts/files/PlayfairDisplay-Variable.woff2?url';
import robotoURL from '@openstudio/fonts/files/Roboto-Variable.woff2?url';
import robotoCondensedURL from '@openstudio/fonts/files/RobotoCondensed-Variable.woff2?url';
import schibstedURL from '@openstudio/fonts/files/SchibstedGrotesk-Variable.woff2?url';
import sourceSansURL from '@openstudio/fonts/files/SourceSans3-Variable.woff2?url';
import serifURL from '@openstudio/fonts/files/SourceSerif4-Variable.woff2?url';
import type { ThemeAssetFont } from './theme-library';

interface BundledChartFont {
  family: string;
  url: string;
  weight: string;
  style: 'normal';
}
/** A bundled font a theme can choose: its name, the CSS stack a theme stores, and its kind. */
export interface ChartFontChoice {
  label: string;
  stack: string;
  kind: 'Sans' | 'Condensed' | 'Serif';
}
const SANS = 'Arial, sans-serif';
const SERIF = 'Georgia, serif';
function entry(
  family: string,
  url: string,
  weight: string,
  kind: ChartFontChoice['kind'],
  stack = `${/\s|\d/.test(family) ? `"${family}"` : family}, ${kind === 'Serif' ? SERIF : kind === 'Condensed' ? `"Arial Narrow", ${SANS}` : SANS}`,
) {
  return { face: { family, url, weight, style: 'normal' } as BundledChartFont, kind, stack };
}
/** The one record of the chart fonts OpenStudio ships, sans first. Each is a variable Latin subset from @fontsource-variable 5.3 (SIL OFL) with a face in `styles/app.css` and its license in `public/`; `fonts.browser.test.tsx` checks all three agree. Inter, Schibsted Grotesk and Source Serif 4 keep the Clarity and Broadsheet stacks so those themes show their font by name. */
const CATALOG = [
  entry('Inter', interURL, '100 900', 'Sans', builtInTheme('clarity')?.config.fonts?.family),
  entry(
    'Schibsted Grotesk Variable',
    schibstedURL,
    '400 900',
    'Sans',
    builtInTheme('clarity')?.config.chrome?.title?.fontFamily,
  ),
  entry('Roboto', robotoURL, '100 900', 'Sans'),
  entry('Open Sans', openSansURL, '300 800', 'Sans'),
  entry('Source Sans 3', sourceSansURL, '200 900', 'Sans'),
  entry('Libre Franklin', libreFranklinURL, '100 900', 'Sans'),
  entry('IBM Plex Sans', ibmPlexSansURL, '100 700', 'Sans'),
  entry('Montserrat', montserratURL, '100 900', 'Sans'),
  entry('Roboto Condensed', robotoCondensedURL, '100 900', 'Condensed'),
  entry(
    'Source Serif 4',
    serifURL,
    '200 900',
    'Serif',
    builtInTheme('broadsheet')?.config.fonts?.family,
  ),
  entry('Merriweather', merriweatherURL, '300 900', 'Serif'),
  entry('Lora', loraURL, '400 700', 'Serif'),
  entry('Playfair Display', playfairDisplayURL, '400 900', 'Serif'),
];
/** The default theme's font, which every embed ships. */
export const INTER_FONT: BundledChartFont = CATALOG[0].face;
/** Every bundled face by family name. "Inter Variable" is the Clarity stack's alias for Inter, so the folder writes the Inter file once. */
export const BUNDLED_CHART_FONTS: Readonly<Record<string, BundledChartFont>> = {
  'Inter Variable': INTER_FONT,
  ...Object.fromEntries(CATALOG.map(({ face }) => [face.family, face])),
};
export const BUNDLED_CHART_FAMILIES: readonly string[] = Object.keys(BUNDLED_CHART_FONTS);
/** The families an upload can't take: the Clarity and Broadsheet fonts built-in themes rely on. A theme's own faces of any other bundled family replace the bundled face. */
export const RESERVED_UPLOAD_FAMILIES: readonly string[] = [
  'Inter Variable',
  'Inter',
  // Only the registered name is bundled. Older uploads can use the shorter name.
  'Schibsted Grotesk Variable',
  'Source Serif 4',
];
/** The Font and Title font options. */
export const CHART_FONT_CHOICES: readonly ChartFontChoice[] = CATALOG.map(
  ({ face, kind, stack }) => ({ label: face.family, stack, kind }),
);
export interface FontRegistration {
  release(): void;
}

interface RegisteredFace {
  face: FontFace;
  references: number;
  loaded: Promise<void>;
}
const registered = new Map<string, RegisteredFace>();

/** Adds a FontFace per font to document.fonts (ref-counted by family, weight, style and bytes) and awaits load. A failed face logs one console.warn naming the family and is removed. Never rejects. */
export async function registerFonts(fonts: readonly ThemeAssetFont[]): Promise<FontRegistration> {
  const owned = new Map<string, RegisteredFace>();
  for (const font of fonts) {
    try {
      const bytes = new Uint8Array(font.bytes);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const hash = Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
      const key = JSON.stringify([font.family, font.weight, font.style, hash]);
      if (owned.has(key)) continue;
      let entry = registered.get(key);
      if (!entry) {
        const face = new FontFace(font.family, bytes, {
          weight: font.weight,
          style: font.style,
        });
        document.fonts.add(face);
        const created: RegisteredFace = { face, references: 0, loaded: Promise.resolve() };
        registered.set(key, created);
        created.loaded = Promise.resolve()
          .then(() => face.load())
          .then(
            () => {},
            (cause: unknown) => {
              document.fonts.delete(face);
              if (registered.get(key) === created) registered.delete(key);
              console.warn(`Could not load the font “${font.family}”.`, cause);
            },
          );
        entry = created;
      }
      entry.references += 1;
      owned.set(key, entry);
    } catch (cause) {
      console.warn(`Could not load the font “${font.family}”.`, cause);
    }
  }
  await Promise.all([...owned.values()].map(({ loaded }) => loaded));
  let released = false;
  return {
    release() {
      if (released) return;
      released = true;
      for (const [key, entry] of owned) {
        entry.references -= 1;
        if (entry.references === 0) {
          document.fonts.delete(entry.face);
          if (registered.get(key) === entry) registered.delete(key);
        }
      }
    },
  };
}
