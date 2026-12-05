// @vitest-environment node
/** The real Astro section: the three renders under the figure's rule, with no caption under them. */
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { Window } from 'happy-dom';
import { expect, it } from 'vitest';
import Themes from './Themes.astro';

it('server-renders the three theme renders with no figure caption or Source line', async () => {
  const container = await AstroContainer.create();
  const window = new Window();
  try {
    window.document.body.innerHTML = await container.renderToString(Themes);
    const figure = window.document.querySelector('.pub-figure');
    expect({
      renders: [...(figure?.querySelectorAll('.themes-name') ?? [])].map((name) => name.textContent),
      captions: figure?.querySelectorAll(':scope > figcaption').length,
      sourceText: figure?.textContent?.includes('Source:'),
    }).toEqual({ renders: ['Broadsheet', 'Quarterly', 'Loud'], captions: 0, sourceText: false });
  } finally {
    await window.happyDOM.close();
  }
});
