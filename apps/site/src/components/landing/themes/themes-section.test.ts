// @vitest-environment node
/** The real Astro section: each theme drawn at both widths in the carousel, with no caption under the figure. */
import reactRenderer from '@astrojs/react/server.js';
import { within } from '@testing-library/dom';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { Window } from 'happy-dom';
import { expect, it } from 'vitest';
import { ELECTRICITY_SOURCES, THEME_RENDER_WIDTHS } from '../../../landing/themes';
import Themes from './Themes.astro';

const THEME_NAMES = ['Broadsheet', 'Quarterly', 'Loud'];
/** The name OpenChart gives each drawing of the themes chart. */
const CHART_NAME = `Bar chart showing France runs on nuclear, India on coal with 5 series (${ELECTRICITY_SOURCES.join(', ')}) (35 data points)`;

/** The width in the viewBox of a drawing's SVG, the width it was drawn at. */
function drawnWidth(drawing: HTMLElement): string | undefined {
  return drawing.closest('svg')?.getAttribute('viewBox')?.split(' ')[2];
}

it('server-renders every theme at both widths, Broadsheet in focus, with no figure caption', async () => {
  const container = await AstroContainer.create();
  container.addServerRenderer({ renderer: reactRenderer });
  const window = new Window();
  try {
    window.document.body.innerHTML = await container.renderToString(Themes);
    const rendered = within(window.document.body as unknown as HTMLElement);
    // The published figure is the one not named for a theme. A caption has no role to query by;
    // under the figure it would be visible text outside the themes list.
    const figure = rendered.getByRole('figure', { name: '' });
    const published = within(figure);
    const themes = published.getByRole('list', { name: 'The chart in three themes' });
    expect({
      figures: rendered.getAllByRole('figure').length,
      names: published
        .getAllByRole('button')
        .map((name) => [name.textContent, name.getAttribute('aria-pressed')]),
      drawings: THEME_NAMES.map((theme) => [
        theme,
        within(published.getByRole('figure', { name: theme }))
          .getAllByRole('img', { name: CHART_NAME })
          .map(drawnWidth),
      ]),
      allDrawings: published.getAllByRole('img').length,
      textOutsideThemes: published
        .queryAllByText(/\S/)
        .filter((text) => !themes.contains(text))
        .map((text) => text.textContent),
      sourceLines: published.queryAllByText(/Source:/).map((line) => line.textContent),
    }).toEqual({
      figures: 1 + THEME_NAMES.length,
      names: [
        ['Broadsheet', 'true'],
        ['Quarterly', 'false'],
        ['Loud', 'false'],
      ],
      drawings: THEME_NAMES.map((theme) => [
        theme,
        [String(THEME_RENDER_WIDTHS.narrow), String(THEME_RENDER_WIDTHS.wide)],
      ]),
      allDrawings: 2 * THEME_NAMES.length,
      textOutsideThemes: ['Pause'],
      sourceLines: [],
    });
  } finally {
    await window.happyDOM.close();
  }
});
