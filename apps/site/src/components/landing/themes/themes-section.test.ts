// @vitest-environment node
/** The real Astro section: each theme drawn at both widths in the carousel, with no caption under the figure. */
import reactRenderer from '@astrojs/react/server.js';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { Window } from 'happy-dom';
import { expect, it } from 'vitest';
import { THEME_RENDER_WIDTHS } from '../../../landing/themes';
import Themes from './Themes.astro';

it('server-renders every theme at both widths, Broadsheet in focus, with no figure caption', async () => {
  const container = await AstroContainer.create();
  container.addServerRenderer({ renderer: reactRenderer });
  const window = new Window();
  try {
    window.document.body.innerHTML = await container.renderToString(Themes);
    const figure = window.document.querySelector('.pub-figure');
    const names = [...(figure?.querySelectorAll('button[aria-pressed]') ?? [])];
    const drawings = [...(figure?.querySelectorAll('[data-render]') ?? [])];
    expect({
      names: names.map((name) => [name.textContent, name.getAttribute('aria-pressed')]),
      drawings: drawings.map((drawing) => [
        drawing.getAttribute('data-render'),
        drawing.querySelector('svg')?.getAttribute('viewBox')?.split(' ')[2],
      ]),
      captions: figure?.querySelectorAll(':scope > figcaption').length,
      sourceText: figure?.textContent?.includes('Source:'),
    }).toEqual({
      names: [
        ['Broadsheet', 'true'],
        ['Quarterly', 'false'],
        ['Loud', 'false'],
      ],
      drawings: [0, 1, 2].flatMap(() => [
        ['narrow', String(THEME_RENDER_WIDTHS.narrow)],
        ['wide', String(THEME_RENDER_WIDTHS.wide)],
      ]),
      captions: 0,
      sourceText: false,
    });
  } finally {
    await window.happyDOM.close();
  }
});
