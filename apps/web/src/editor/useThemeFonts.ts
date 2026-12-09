/** Owns uploaded font faces for the open chart, including cross-tab theme changes. */

import type { StudioProject } from '@openstudio/core/project';
import { themeFamilies } from '@openstudio/core/theme/files';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type FontRegistration, registerFonts } from '../themes/fonts';
import { onThemeChange } from '../themes/theme-events';
import { type ThemeAssets, themeAssets } from '../themes/theme-library';

export function useThemeFonts(themes: ThemeStore, project: StudioProject) {
  const [loaded, setLoaded] = useState<{ key: string; assets: ThemeAssets } | null>(null);
  const registration = useRef<FontRegistration | null>(null);
  const latestProject = useRef(project);
  useLayoutEffect(() => {
    latestProject.current = project;
  }, [project]);
  const fontsKey = fontKey(project);
  useEffect(
    () => () => {
      registration.current?.release();
      registration.current = null;
    },
    [],
  );
  useEffect(() => {
    let active = true;
    let generation = 0;
    async function load() {
      const current = ++generation;
      setLoaded(null);
      const assets = await themeAssets(themes, latestProject.current);
      if (!active || current !== generation || fontsKey !== fontKey(latestProject.current)) return;
      const next = await registerFonts(assets.fonts);
      if (!active || current !== generation || fontsKey !== fontKey(latestProject.current)) {
        next.release();
        return;
      }
      const previous = registration.current;
      registration.current = next;
      previous?.release();
      setLoaded({ key: fontsKey, assets });
    }
    void load();
    const unsubscribe = onThemeChange((event) => {
      if (event.type === 'themeChanged') void load();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [themes, fontsKey]);
  return loaded?.key === fontsKey ? loaded.assets : null;
}

function fontKey(project: StudioProject): string {
  return JSON.stringify([themeFamilies(project.spec.theme), project.theme?.ref?.id]);
}
