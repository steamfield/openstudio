// @vitest-environment node
/**
 * PublishedFigure rendered for real by Astro: the frame's parts in order with
 * their entrances, and the caption ending in the Source line. Astro renders
 * components only in the node environment, so the markup is parsed in a
 * happy-dom Window.
 */
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { Window } from 'happy-dom';
import { expect, it } from 'vitest';
import PublishedFigure from './PublishedFigure.astro';

/** The figure's class, reveal and each part as [tag, class, entrance], with the caption's text. */
async function figureParts(props: Record<string, unknown>) {
  const container = await AstroContainer.create();
  const window = new Window();
  try {
    window.document.body.innerHTML = await container.renderToString(PublishedFigure, {
      props,
      slots: { default: '<svg role="img"></svg>' },
    });
    const figure = window.document.querySelector('figure');
    return {
      figure: [figure?.getAttribute('class'), figure?.hasAttribute('data-reveal')],
      parts: [...(figure?.children ?? [])].map((part) => [
        part.localName,
        part.getAttribute('class'),
        part.getAttribute('data-motion'),
      ]),
      caption: figure?.querySelector('figcaption')?.textContent?.replace(/\s+/g, ' ').trim(),
    };
  } finally {
    await window.happyDOM.close();
  }
}

it('frames a chart with its rule, headline, deck and a caption ending in the Source line', async () => {
  expect(
    await figureParts({
      title: 'Life expectancy rose everywhere',
      deck: 'Years at birth, by country.',
      note: 'The same chart at five stages.',
      source: { label: 'World Bank', url: 'https://data.worldbank.org/' },
      class: 'hero-figure',
    }),
  ).toEqual({
    figure: ['pub-figure hero-figure', true],
    parts: [
      ['div', 'rule-axis', 'wipe'],
      ['h3', 'pub-figure-title', 'lift-sm'],
      ['p', 'pub-figure-deck', 'lift-sm'],
      ['div', 'pub-figure-body', null],
      ['figcaption', 'figure-caption pub-figure-caption', 'quiet'],
    ],
    caption: 'The same chart at five stages. Source: World Bank.',
  });
});

it('gives the body the entrance a section asks for, and writes no caption without one', async () => {
  expect(
    await figureParts({ class: 'figure-hairline', bodyMotion: 'scale-in-media', reveal: false }),
  ).toEqual({
    figure: ['pub-figure figure-hairline', false],
    parts: [
      ['div', 'rule-axis', 'wipe'],
      ['div', 'pub-figure-body', 'scale-in-media'],
    ],
    caption: undefined,
  });
});
