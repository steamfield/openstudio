import type { ThemeAssetFont } from './theme-library';
export const BUNDLED_CHART_FAMILIES: readonly string[] = [
  'Inter Variable',
  'Inter',
  'Source Serif 4',
];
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
