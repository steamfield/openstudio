/**
 * The themes section's three charts, made at build time: the electricity chart
 * as a project, each theme applied with the editor's real `theme.apply`, then
 * drawn as static SVG with measured text. The page shows these SVGs as they
 * are, so no JavaScript is needed to see them.
 */
import {
  THEME_DEMOS,
  THEME_RENDER_WIDTHS,
  type ThemeDemo,
  themesChart,
} from '../../../landing/themes';
import {
  demoContext,
  runOperation,
  type StaticSvgOptions,
  sampleProject,
} from '../../../lib/studio-demo';
import { builtInThemeInput, measuredSvg } from '../../../lib/studio-export';

/** One theme's render, ready for the page. */
export type ThemeRender = { id: string; name: string; note: string; svg: string };

/** Thrown at build time when `theme.apply` refuses a section theme; the message names the file and gives the operation's reason. */
export class ThemeRefusedError extends Error {
  override name = 'ThemeRefusedError';
}

/** What `theme.apply` takes for one demo: a built-in theme from core, or the file as written. */
function themeInputFor(demo: ThemeDemo): unknown {
  return demo.kind === 'built-in' ? builtInThemeInput(demo.id) : demo.file;
}

/**
 * The chart in each theme of THEME_DEMOS, left to right, drawn `width` wide.
 * @throws {ThemeRefusedError} When `theme.apply` refuses a theme, naming it.
 */
export async function themeRenders(
  width: number = THEME_RENDER_WIDTHS.narrow,
  darkMode: StaticSvgOptions['darkMode'] = 'off',
): Promise<ThemeRender[]> {
  const chart = sampleProject(themesChart);
  return Promise.all(
    THEME_DEMOS.map(async (demo) => {
      const result = runOperation(
        chart,
        { name: 'theme.apply', input: { theme: themeInputFor(demo) } },
        demoContext('themes'),
      );
      if (!result.ok) {
        const file = demo.kind === 'file' ? demo.path : 'src/landing/themes.ts';
        throw new ThemeRefusedError(`${file}: theme.apply refused ${demo.name}. ${result.message}`);
      }
      const id = demo.kind === 'built-in' ? demo.id : demo.file.id;
      const options: StaticSvgOptions = {
        width,
        darkMode,
        idPrefix: `theme-${id}-${width}`,
        ...(width === THEME_RENDER_WIDTHS.narrow ? { height: 400, chromeLayout: 'subtract' } : {}),
      };
      const svg = await measuredSvg(result.project, options);
      return { id, name: demo.name, note: demo.note, svg };
    }),
  );
}
