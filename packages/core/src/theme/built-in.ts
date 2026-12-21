/** Built-in chart themes pin their light and dark settings independently of engine defaults. */
import { mergeThemeConfig, type ThemeConfig } from '@opendata-ai/openchart-core';
import type { StudioTheme } from './types';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

// Each row is one series. Lines also color endpoint text, so light mode uses darker
// ink there than on large fills. On dark paper the same ink works for both.
function palette(...rows: [line: string, dark: string, fill?: string][]) {
  return {
    categorical: rows.map(([light, dark]) => ({ light, dark })),
    categoricalFill: rows.map(([line, dark, fill]) => ({ light: fill ?? line, dark })),
  };
}

/** The compact default stored on new charts and samples. */
export const CLARITY_SNAPSHOT = deepFreeze({
  colors: {
    ...palette(
      ['#1f6afc', '#0098ec', '#005f9a'],
      ['#960000', '#ff6253', '#be0600'],
      ['#00754d', '#49e6a3', '#00a282'],
      ['#a00eb2', '#feacff', '#d447d2'],
      ['#966e00', '#ffea63', '#c08400'],
      ['#26303d', '#b9c0c6', '#222320'],
    ),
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
} satisfies ThemeConfig);

/** Explicit settings shared by every built-in; these do not follow future engine defaults. */
const SHARED_CONFIG: ThemeConfig = {
  colors: {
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
      light: '#27272a',
      dark: '#d1d5db',
    },
    annotationMuted: {
      light: '#52525b',
      dark: '#9ca3af',
    },
    muted: {
      light: '#d4d4d8',
      dark: '#52525b',
    },
    annotationLeader: {
      light: '#85858a',
      dark: '#9aa0a6',
    },
    annotationRule: {
      light: '#6b6b70',
      dark: '#9ca3af',
    },
    annotationRangeFill: {
      light: '#09090b',
      dark: '#fafafa',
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
 * family unless the theme supplies a separate headline face.
 */
const CLARITY_CONFIG = mergeThemeConfig(SHARED_CONFIG, {
  colors: CLARITY_SNAPSHOT.colors,
  chrome: {
    title: {
      fontFamily:
        '"Schibsted Grotesk Variable", "Schibsted Grotesk", "Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    },
  },
});

const BROADSHEET_CONFIG = mergeThemeConfig(SHARED_CONFIG, {
  colors: {
    ...palette(
      ['#10547e', '#80afe6', '#1c5d87'],
      ['#bc322d', '#fe7462', '#bd3028'],
      ['#09836c', '#54db99', '#3f9b7d'],
      ['#a46600', '#ffd36b', '#b58010'],
      ['#601c4e', '#ce86ae', '#641f51'],
      ['#52473d', '#d5d1d2', '#605349'],
    ),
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
    ...palette(
      ['#005b4e', '#23c5bc', '#00675b'],
      ['#c74e05', '#ff9142', '#d75814'],
      ['#403971', '#9298fd', '#3d3b72'],
      ['#bb4777', '#ec5a8e', '#ca4f84'],
      ['#6b7b43', '#bde37b', '#82924f'],
      ['#237ca9', '#a5daff', '#5095c0'],
    ),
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
// Publication styles use the bundled faces, including in offline exports.
type Ink = { light: string; dark: string };

function publication({
  colors,
  paper,
  ink,
  axis,
  gridline,
  family,
  headline = family,
  size,
  weight,
  padding,
  rule = null,
}: {
  colors: ReturnType<typeof palette>;
  paper: Ink;
  ink: Ink;
  axis: Ink;
  gridline: Ink;
  family: string;
  headline?: string;
  size: number;
  weight: 600 | 700 | 800;
  padding: number;
  rule?: ThemeConfig['rule'];
}) {
  return mergeThemeConfig(SHARED_CONFIG, {
    colors: {
      ...colors,
      background: paper,
      text: ink,
      axis,
      gridline,
      gridlineZero: axis,
      annotationPlate: paper,
      annotationMarkerFill: paper,
      annotationText: axis,
    },
    fonts: { family, sizes: { title: size } },
    spacing: { padding, chromeToChart: padding },
    chrome: {
      eyebrow: { color: rule?.color ?? colors.categorical[0], fontWeight: 700 },
      title: { fontFamily: headline, fontSize: size, fontWeight: weight, color: ink },
      subtitle: { color: axis },
      source: { color: axis },
      byline: { color: axis },
      footer: { color: axis },
    },
    rule,
    borderRadius: 0,
  });
}

const RECORD_CONFIG = publication({
  colors: palette(
    ['#1179bb', '#63c0ff', '#1189d0'],
    ['#cd2035', '#fa6b6d', '#c01819'],
    ['#1e5510', '#93cea8', '#2f674f'],
    ['#a66700', '#ffd371', '#bd8108'],
    ['#753c8a', '#b27ac3', '#7b4696'],
    ['#555555', '#ada8b7', '#4e4a60'],
  ),
  paper: { light: '#ffffff', dark: '#151515' },
  ink: { light: '#121212', dark: '#f7f7f7' },
  axis: { light: '#555555', dark: '#c0c0c0' },
  gridline: { light: '#e4e4e4', dark: '#383838' },
  family: '"Libre Franklin", Arial, sans-serif',
  headline: '"Source Serif 4", Georgia, serif',
  size: 30,
  weight: 700,
  padding: 20,
});

const WEEKLY_CONFIG = publication({
  colors: palette(
    ['#004782', '#4fbcf6', '#005990'],
    ['#b30032', '#ff6f76', '#dc464c'],
    ['#007951', '#a6ebc4', '#00928e'],
    ['#8f6000', '#ffd456', '#a87800'],
    ['#5a1c4e', '#ca7db5', '#5a1d55'],
    ['#59646e', '#cacee0', '#4a5352'],
  ),
  paper: { light: '#e9edf0', dark: '#11212d' },
  ink: { light: '#0c0c0c', dark: '#f8fbfc' },
  axis: { light: '#3f5661', dark: '#bdcfd7' },
  gridline: { light: '#b7c6cf', dark: '#3f5661' },
  family: '"Source Sans 3", Arial, sans-serif',
  size: 27,
  weight: 800,
  padding: 16,
  rule: { color: { light: '#d62926', dark: '#ff7168' }, width: 44, thickness: 5 },
});

const ATLAS_CONFIG = publication({
  colors: palette(
    ['#536492', '#9baffa', '#495e8a'],
    ['#c1503e', '#ff9480', '#c4523e'],
    ['#00837b', '#04a9a5', '#199088'],
    ['#935cbf', '#f8a7dc', '#b96fc5'],
    ['#18470f', '#709b3a', '#124109'],
    ['#9d6b00', '#fdd96c', '#b27e02'],
  ),
  paper: { light: '#ffffff', dark: '#131c2b' },
  ink: { light: '#2d2e2d', dark: '#f1f4fa' },
  axis: { light: '#5b5b5b', dark: '#bdc6d2' },
  gridline: { light: '#dddddd', dark: '#394354' },
  family: '"Open Sans", Arial, sans-serif',
  headline: '"Playfair Display", Georgia, serif',
  size: 28,
  weight: 600,
  padding: 24,
});

const LEDGER_CONFIG = publication({
  colors: palette(
    ['#0a4b8f', '#90bcff', '#04549b'],
    ['#a62151', '#fe7498', '#ae2f5b'],
    ['#007b76', '#59e5d7', '#169392'],
    ['#a45b00', '#ffbc5e', '#ad6409'],
    ['#54265e', '#b57ac2', '#552561'],
    ['#746f3b', '#b4b976', '#78733e'],
  ),
  paper: { light: '#fff1e5', dark: '#241e1b' },
  ink: { light: '#33302e', dark: '#fff1e5' },
  axis: { light: '#60534b', dark: '#d8c9ba' },
  gridline: { light: '#cec6b9', dark: '#574b42' },
  family: '"IBM Plex Sans", Arial, sans-serif',
  headline: 'Lora, Georgia, serif',
  size: 25,
  weight: 600,
  padding: 18,
});

const BULLETIN_CONFIG = publication({
  colors: palette(
    ['#0f7e9f', '#5fd1fb', '#007090'],
    ['#a66700', '#ffbe3d', '#bf7c00'],
    ['#89204e', '#e87cac', '#8a204b'],
    ['#537f52', '#74c58d', '#2ba07a'],
    ['#20264f', '#9c96f9', '#1f2852'],
    ['#b22825', '#fc754f', '#c33a27'],
  ),
  paper: { light: '#ffffff', dark: '#141c22' },
  ink: { light: '#222222', dark: '#ffffff' },
  axis: { light: '#444444', dark: '#c4cdd3' },
  gridline: { light: '#cbcbcb', dark: '#43515a' },
  family: 'Roboto, Arial, sans-serif',
  size: 29,
  weight: 800,
  padding: 14,
});

const HIGH_CONTRAST_CONFIG = mergeThemeConfig(SHARED_CONFIG, {
  colors: {
    ...palette(
      ['#000000', '#ffffff'],
      ['#0044cf', '#4b97fb'],
      ['#bb4f00', '#ffd137'],
      ['#007c6c', '#17c6a2'],
      ['#9357c8', '#daa4ff'],
      ['#d81e6b', '#ff5781'],
    ),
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
  { id: 'studio-record', name: 'Record', config: RECORD_CONFIG },
  { id: 'studio-weekly', name: 'Weekly', config: WEEKLY_CONFIG },
  { id: 'studio-atlas', name: 'Atlas', config: ATLAS_CONFIG },
  { id: 'studio-ledger', name: 'Ledger', config: LEDGER_CONFIG },
  { id: 'studio-bulletin', name: 'Bulletin', config: BULLETIN_CONFIG },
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
