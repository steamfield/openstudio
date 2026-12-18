/** The built-ins pin OpenChart 10.0.0-rc.1's config settings, including both color schemes. */
import { mergeThemeConfig, type ThemeConfig } from '@opendata-ai/openchart-core';
import type { StudioTheme } from './types';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

/** The deprecated preset stays exact for legacy chart detection. */
export const CLARITY_SNAPSHOT: Readonly<ThemeConfig> = deepFreeze({
  colors: {
    background: {
      light: '#ffffff',
      dark: '#09090b',
    },
    axis: {
      light: '#52525b',
      dark: '#a1a1aa',
    },
  },
  chrome: {
    eyebrow: {
      color: {
        light: '#0f766e',
        dark: '#5eead4',
      },
    },
  },
});

/** Explicit settings shared by every built-in; these do not follow future engine defaults. */
const SHARED_CONFIG: ThemeConfig = {
  colors: {
    categorical: [
      {
        light: '#0066a7',
        dark: '#75c2f2',
      },
      {
        light: '#9b6d1d',
        dark: '#fecf7e',
      },
      {
        light: '#0b4c39',
        dark: '#1f9a7c',
      },
      {
        light: '#83628d',
        dark: '#f8d6fa',
      },
      {
        light: '#4d5c1d',
        dark: '#9bb272',
      },
      {
        light: '#6e1957',
        dark: '#af639d',
      },
    ],
    categoricalFill: [
      {
        light: '#2278ae',
        dark: '#67b6e7',
      },
      {
        light: '#b08652',
        dark: '#fcc48e',
      },
      {
        light: '#06593f',
        dark: '#449171',
      },
      {
        light: '#987e9c',
        dark: '#eacff5',
      },
      {
        light: '#5a6725',
        dark: '#9aa35d',
      },
      {
        light: '#6c345b',
        dark: '#a16691',
      },
    ],
    sequential: {
      blue: [
        { light: '#e2eff5', dark: '#d4e9f5' },
        { light: '#b7d8ea', dark: '#afd6ee' },
        { light: '#84bbd9', dark: '#84bbdb' },
        { light: '#509bc5', dark: '#5095be' },
        { light: '#2176a9', dark: '#367da9' },
        { light: '#08456e', dark: '#1d6591' },
      ],
      green: ['#e5f5e0', '#c7e9c0', '#a1d99b', '#74c476', '#31a354', '#006d2c'],
      orange: ['#fee6ce', '#fdd0a2', '#fdae6b', '#fd8d3c', '#e6550d', '#a63603'],
      purple: ['#efedf5', '#dadaeb', '#bcbddc', '#9e9ac8', '#756bb1', '#54278f'],
      teal: ['#06b6d4', '#05a3be', '#0490a8', '#037d92', '#026a7c', '#015766', '#004450'],
    },
    diverging: {
      redBlue: ['#b2182b', '#d6604d', '#f4a582', '#f7f7f7', '#92c5de', '#4393c3', '#2166ac'],
      brownTeal: ['#8c510a', '#bf812d', '#dfc27d', '#f6e8c3', '#80cdc1', '#35978f', '#01665e'],
    },
    background: {
      light: '#ffffff',
      dark: '#09090b',
    },
    text: {
      light: '#09090b',
      dark: '#f7f8f8',
    },
    gridline: {
      light: 'rgba(0,0,0,0.05)',
      dark: 'rgba(255,255,255,0.06)',
    },
    gridlineZero: {
      light: 'rgba(0,0,0,0.22)',
      dark: 'rgba(255,255,255,0.24)',
    },
    mapInteriorBorder: {
      light: 'rgba(0,0,0,0.14)',
      dark: 'rgba(255,255,255,0.18)',
    },
    mapOutlineBorder: {
      light: 'rgba(0,0,0,0.40)',
      dark: 'rgba(255,255,255,0.38)',
    },
    hairline: {
      light: 'rgba(0,0,0,0.14)',
      dark: 'rgba(255,255,255,0.14)',
    },
    axis: {
      light: '#52525b',
      dark: '#a1a1aa',
    },
    annotationFill: {
      light: 'rgba(0,0,0,0.04)',
      dark: 'rgba(255,255,255,0.06)',
    },
    annotationText: {
      light: '#71717a',
      dark: '#a1a1aa',
    },
    annotationLabel: {
      light: '#333333',
      dark: '#d1d5db',
    },
    annotationMuted: {
      light: '#6b7280',
      dark: '#9ca3af',
    },
    muted: {
      light: '#d4d4d8',
      dark: '#52525b',
    },
    annotationLeader: {
      light: '#8f8f8f',
      dark: '#9aa0a6',
    },
    annotationRule: {
      light: '#888888',
      dark: '#9ca3af',
    },
    annotationRangeFill: {
      light: '#f0c040',
      dark: '#f0c040',
    },
    annotationMarkerFill: {
      light: '#ffffff',
      dark: '#09090b',
    },
    annotationPlate: {
      light: '#ffffff',
      dark: '#09090b',
    },
    positive: {
      light: '#15803d',
      dark: '#4ade80',
    },
    negative: {
      light: '#dc2626',
      dark: '#f87171',
    },
  },
  fonts: {
    family:
      '"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    mono: '"JetBrains Mono", "Fira Code", "Cascadia Code", monospace',
    sizes: {
      title: 26,
      subtitle: 15,
      body: 13,
      small: 12,
      axisTick: 13,
      metricLabel: 11,
      metricValue: 22,
      endpointLabel: 13,
      endpointValue: 12,
    },
    weights: {
      normal: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
    },
  },
  spacing: {
    padding: 20,
    chromeGap: 6,
    chromeToChart: 16,
    chartToFooter: 12,
    axisMargin: 6,
    xAxisHeight: 26,
    xAxisLabelPadding: 4,
    endpointEntryGap: 6,
    endpointValueGap: 4,
    endpointColumnGap: 18,
  },
  chrome: {
    eyebrow: {
      fontSize: 11,
      fontWeight: 500,
      color: {
        light: '#0f766e',
        dark: '#5eead4',
      },
      lineHeight: 1.4,
    },
    title: {
      fontSize: 26,
      fontWeight: 700,
      color: {
        light: '#09090b',
        dark: '#f7f8f8',
      },
      lineHeight: 1.15,
    },
    subtitle: {
      fontSize: 15,
      fontWeight: 400,
      color: {
        light: '#71717a',
        dark: '#a1a1aa',
      },
      lineHeight: 1.45,
    },
    source: {
      fontSize: 12,
      fontWeight: 400,
      color: {
        light: '#71717a',
        dark: '#a1a1aa',
      },
      lineHeight: 1.4,
    },
    byline: {
      fontSize: 12,
      fontWeight: 400,
      color: {
        light: '#71717a',
        dark: '#a1a1aa',
      },
      lineHeight: 1.4,
    },
    footer: {
      fontSize: 12,
      fontWeight: 400,
      color: {
        light: '#71717a',
        dark: '#a1a1aa',
      },
      lineHeight: 1.4,
    },
  },
  rule: null,
  borderRadius: 8,
  seriesStrategy: 'palette',
};
/**
 * OpenChart's default headline face. A theme that names `fonts.family` draws its headline in that
 * family, so Clarity names this one; the other built-ins keep their headline in their own family.
 */
const CLARITY_CONFIG = mergeThemeConfig(SHARED_CONFIG, {
  chrome: {
    title: {
      fontFamily:
        '"Schibsted Grotesk Variable", "Schibsted Grotesk", "Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    },
  },
});
const BROADSHEET_CONFIG = mergeThemeConfig(SHARED_CONFIG, {
  colors: {
    categorical: [
      {
        light: '#1d5f8a',
        dark: '#5e9fd6',
      },
      {
        light: '#e3120b',
        dark: '#f4655a',
      },
      {
        light: '#7fb0d3',
        dark: '#93c2e2',
      },
      {
        light: '#e0a63b',
        dark: '#e0b267',
      },
      {
        light: '#3a8a6e',
        dark: '#4fb093',
      },
      {
        light: '#8c8680',
        dark: '#9aa1a8',
      },
    ],
    categoricalFill: [
      {
        light: '#3b7097',
        dark: '#80b5e3',
      },
      {
        light: '#ee493a',
        dark: '#ec5b50',
      },
      {
        light: '#97c2e2',
        dark: '#acd3eb',
      },
      {
        light: '#efbb64',
        dark: '#c6ad55',
      },
      {
        light: '#579a81',
        dark: '#5bd2ac',
      },
      {
        light: '#9e9893',
        dark: '#b4b9bf',
      },
    ],
    background: {
      light: '#fffdf9',
      dark: '#12181f',
    },
    text: {
      light: '#1a1714',
      dark: '#e9ebe6',
    },
    gridline: {
      light: 'rgba(26,23,20,0.08)',
      dark: 'rgba(233,235,230,0.07)',
    },
    hairline: {
      light: 'rgba(26,23,20,0.28)',
      dark: 'rgba(233,235,230,0.28)',
    },
    axis: {
      light: '#6b645c',
      dark: '#9aa4ad',
    },
    annotationFill: {
      light: 'rgba(26,23,20,0.05)',
      dark: 'rgba(233,235,230,0.07)',
    },
    annotationText: {
      light: '#6b645c',
      dark: '#9aa4ad',
    },
    annotationMarkerFill: {
      light: '#fffdf9',
      dark: '#12181f',
    },
    annotationPlate: {
      light: '#fffdf9',
      dark: '#12181f',
    },
  },
  fonts: {
    family: '"Source Serif 4", Georgia, serif',
    sizes: {
      title: 24,
      subtitle: 14,
      small: 11,
      axisTick: 12,
    },
  },
  spacing: {
    chromeGap: 8,
  },
  chrome: {
    eyebrow: {
      fontWeight: 700,
      color: {
        light: '#e3120b',
        dark: '#f4463f',
      },
    },
    title: {
      fontSize: 24,
      fontWeight: 700,
      color: {
        light: '#1a1714',
        dark: '#e9ebe6',
      },
      lineHeight: 1.18,
    },
    subtitle: {
      fontSize: 14,
    },
    source: {
      fontSize: 11,
    },
    byline: {
      fontSize: 11,
    },
    footer: {
      fontSize: 11,
    },
  },
  rule: {
    color: {
      light: '#e3120b',
      dark: '#f4463f',
    },
    width: 40,
    thickness: 3,
  },
  borderRadius: 0,
});
// Wire uses 12px axis labels to meet the engine's Publish check.
const WIRE_CONFIG = mergeThemeConfig(SHARED_CONFIG, {
  colors: {
    background: {
      light: '#ffffff',
      dark: '#0a0a0a',
    },
    text: {
      light: '#171717',
      dark: '#ededed',
    },
    gridline: {
      light: 'rgba(0,0,0,0.06)',
      dark: 'rgba(255,255,255,0.06)',
    },
    axis: {
      light: '#737373',
      dark: '#a3a3a3',
    },
    annotationMarkerFill: {
      light: '#ffffff',
      dark: '#0a0a0a',
    },
    annotationPlate: {
      light: '#ffffff',
      dark: '#0a0a0a',
    },
  },
  fonts: {
    sizes: {
      title: 16,
      subtitle: 12,
      body: 11,
      small: 10,
      axisTick: 12,
    },
  },
  spacing: {
    padding: 12,
    chromeGap: 2,
    chromeToChart: 4,
    chartToFooter: 4,
  },
  chrome: {
    eyebrow: {
      color: {
        light: '#0e7490',
        dark: '#06b6d4',
      },
    },
    title: {
      fontSize: 16,
      fontWeight: 600,
      color: {
        light: '#171717',
        dark: '#ededed',
      },
      lineHeight: 1.25,
    },
    subtitle: {
      fontSize: 12,
      lineHeight: 1.3,
    },
    source: {
      fontSize: 10,
    },
    byline: {
      fontSize: 10,
    },
    footer: {
      fontSize: 10,
    },
  },
  borderRadius: 2,
});
const HIGH_CONTRAST_CONFIG = mergeThemeConfig(SHARED_CONFIG, {
  colors: {
    categorical: [
      {
        light: '#000000',
        dark: '#ffffff',
      },
      {
        light: '#447744',
        dark: '#447744',
      },
      {
        light: '#ff0000',
        dark: '#ff0000',
      },
      {
        light: '#9977ff',
        dark: '#9977ff',
      },
      {
        light: '#0044ff',
        dark: '#0044ff',
      },
      {
        light: '#ff4499',
        dark: '#ff4499',
      },
    ],
    categoricalFill: [
      {
        light: '#000000',
        dark: '#ffffff',
      },
      {
        light: '#447744',
        dark: '#447744',
      },
      {
        light: '#ff0000',
        dark: '#ff0000',
      },
      {
        light: '#9977ff',
        dark: '#9977ff',
      },
      {
        light: '#0044ff',
        dark: '#0044ff',
      },
      {
        light: '#ff4499',
        dark: '#ff4499',
      },
    ],
    text: {
      light: '#000000',
      dark: '#ffffff',
    },
    gridline: {
      light: '#555555',
      dark: '#dddddd',
    },
    axis: {
      light: '#333333',
      dark: '#eeeeee',
    },
  },
  chrome: {
    eyebrow: {
      color: {
        light: '#333333',
        dark: '#eeeeee',
      },
    },
    title: {
      color: {
        light: '#000000',
        dark: '#ffffff',
      },
    },
    subtitle: {
      color: {
        light: '#333333',
        dark: '#eeeeee',
      },
    },
    source: {
      color: {
        light: '#333333',
        dark: '#eeeeee',
      },
    },
    byline: {
      color: {
        light: '#333333',
        dark: '#eeeeee',
      },
    },
    footer: {
      color: {
        light: '#333333',
        dark: '#eeeeee',
      },
    },
  },
});

/** The built-in themes, in BUILT_IN_IDS order. */
export const BUILT_IN_THEMES: readonly StudioTheme[] = [
  { id: 'clarity', name: 'Clarity', config: CLARITY_CONFIG },
  { id: 'broadsheet', name: 'Broadsheet', config: BROADSHEET_CONFIG },
  { id: 'wire', name: 'Wire', config: WIRE_CONFIG },
  { id: 'high-contrast', name: 'High contrast', config: HIGH_CONTRAST_CONFIG },
].map((theme) => {
  if (!theme.config) throw new Error('A built-in theme must have a config.');
  return {
    ...theme,
    config: deepFreeze(theme.config),
    format: 'openstudio-theme',
    version: 1,
    fonts: [],
    footer: { attribution: true },
  };
});

/** The built-in theme with this id, if any. */
export function builtInTheme(id: string): StudioTheme | undefined {
  return BUILT_IN_THEMES.find((theme) => theme.id === id);
}
