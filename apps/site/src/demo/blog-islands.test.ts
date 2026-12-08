import { expect, it } from 'vitest';
import { blogIslandProblems, hasFigures } from './blog-islands';
import { demoEntries } from './registry';

const FIGURE_POST = 'import F from "x.astro";\n\n<BlogFigure figure={figures.a} />\n';

it('registers the blog figure islands as blog demos, none of them also a landing or docs demo', () => {
  expect(
    demoEntries.filter((entry) => entry.kind === 'blog').map(({ id, island }) => ({ id, island })),
  ).toEqual([
    { id: 'blog/toggle', island: 'ToggleFigure' },
    { id: 'blog/vision', island: 'VisionFigure' },
    { id: 'blog/embed-compare', island: 'EmbedCompare' },
  ]);
});

it('finds figures from either tag, and none in plain prose that mentions one', () => {
  expect(hasFigures(FIGURE_POST)).toBe(true);
  expect(hasFigures('<AnnotateTry caption="x" />')).toBe(true);
  expect(hasFigures('Use the BlogFigure tag, or `<Walkthrough />`.')).toBe(false);
});

it('passes a post that hydrates nothing, with or without figures', () => {
  expect(blogIslandProblems('blog/a/index.html', [], 'Just text.', demoEntries)).toEqual([]);
  expect(blogIslandProblems('blog/a/index.html', [], FIGURE_POST, demoEntries)).toEqual([]);
});

it('passes a figure post that hydrates blog islands and the reused PublishFrame and AnnotateDemo', () => {
  expect(
    blogIslandProblems(
      'blog/a/index.html',
      ['ToggleFigure', 'VisionFigure', 'EmbedCompare', 'PublishFrame', 'AnnotateDemo'],
      FIGURE_POST,
      demoEntries,
    ),
  ).toEqual([]);
});

it('names an island a figure post may not hydrate, whether unregistered or another page’s demo', () => {
  expect(
    blogIslandProblems(
      'blog/a/index.html',
      ['MadeUpIsland', 'RefineDemo', 'FirstChart', 'ToggleFigure'],
      FIGURE_POST,
      demoEntries,
    ),
  ).toEqual([
    'blog/a/index.html: hydrates MadeUpIsland, which is not a blog figure island',
    'blog/a/index.html: hydrates RefineDemo, which is not a blog figure island',
    'blog/a/index.html: hydrates FirstChart, which is not a blog figure island',
  ]);
});

it('names any island on a post with no figure', () => {
  expect(
    blogIslandProblems('blog/a/index.html', ['ToggleFigure'], 'Just text.', demoEntries),
  ).toEqual(['blog/a/index.html: hydrates ToggleFigure, but the post has no figure']);
});
