/** Owns uploaded font faces for the open chart, including cross-tab theme changes. */
import type { StudioProject } from '@openstudio/core/project';
import { useEffect, useState } from 'react';
import type { ThemeStore } from '../store/theme-types';
import { type FontRegistration, registerFonts } from '../themes/fonts';
import { onThemeChange } from '../themes/theme-events';
import { themeAssets } from '../themes/theme-library';

export function useThemeFonts(themes: ThemeStore, project: StudioProject): string[] {
  const [missing, setMissing] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    let generation = 0;
    let registration: FontRegistration | undefined;
    async function load() {
      const current = ++generation;
      const assets = await themeAssets(themes, project);
      if (!active || current !== generation) return;
      const next = await registerFonts(assets.fonts);
      if (!active || current !== generation) {
        next.release();
        return;
      }
      registration?.release();
      registration = next;
      setMissing(assets.missingFamilies);
    }
    void load();
    const unsubscribe = onThemeChange((event) => {
      if (event.type === 'themeChanged') void load();
    });
    return () => {
      active = false;
      unsubscribe();
      registration?.release();
    };
  }, [themes, project]);
  return missing;
}
