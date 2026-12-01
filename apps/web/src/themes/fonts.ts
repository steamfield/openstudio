import serifURL from '../assets/fonts/SourceSerif4-Variable.woff2?url';
import interURL from '../assets/InterVariable.woff2?url';
import type { ThemeAssetFont } from './theme-library';

interface BundledChartFont {
  family: string;
  url: string;
  weight: string;
  style: 'normal';
}
const inter: BundledChartFont = {
  family: 'Inter',
  url: interURL,
  weight: '100 900',
  style: 'normal',
};
/** Aliases share the same face, so the folder writes the Inter file once. */
export const BUNDLED_CHART_FONTS = {
  'Inter Variable': inter,
  Inter: inter,
  'Source Serif 4': { family: 'Source Serif 4', url: serifURL, weight: '200 900', style: 'normal' },
} satisfies Readonly<Record<string, BundledChartFont>>;
export const BUNDLED_CHART_FAMILIES: readonly string[] = Object.keys(BUNDLED_CHART_FONTS);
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
