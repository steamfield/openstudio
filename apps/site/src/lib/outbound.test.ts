// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"navigation":{"disableMainFrameNavigation":true,"disableFallbackToSetURL":true}}}
import { getByText } from '@testing-library/dom';
import { expect, it } from 'vitest';
import { watchEditorEntries, watchOutboundClicks } from './outbound';

const repoUrl = 'https://github.com/steamfield/openstudio';
const outbound = {
  destination: 'github',
  target_repo: 'steamfield/openstudio',
  product: 'openstudio',
  surface: 'page',
  link_kind: 'source',
};
const editor = { target_kind: 'editor', target_product: 'openstudio', surface: 'page' };

function listen(
  markup: string,
  watch: (doc: Document, send: (props: unknown) => void) => void = watchOutboundClicks,
) {
  const doc = document.implementation.createHTMLDocument();
  doc.body.innerHTML = markup;
  const sent: unknown[] = [];
  watch(doc, (props) => sent.push(props));
  return { doc, sent };
}

function activate(target: Element, type = 'click', button = 0) {
  const event = new MouseEvent(type, { button, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function follow(doc: Document, name: string) {
  return activate(getByText(doc.body, name));
}

it('reports a header star activation and leaves navigation enabled', () => {
  const { doc, sent } = listen(`
    <header><a href="${repoUrl}" data-part="github-star"><span>Star on GitHub</span></a></header>
  `);
  const event = activate(getByText(doc.body, 'Star on GitHub'));
  expect(sent).toEqual([{ ...outbound, surface: 'header', link_kind: 'star' }]);
  expect(event.defaultPrevented).toBe(false);
});

it('reports a footer release link with only the canonical repository slug', () => {
  const { doc, sent } = listen(`
    <footer><a href="https://www.github.com/Steamfield/OpenStudio.GIT/releases?ref=footer#latest">
      Releases
    </a></footer>
  `);
  follow(doc, 'Releases');
  expect(sent).toEqual([{ ...outbound, surface: 'footer' }]);
});

it('honors the nearest marked surface even when a link handler stops bubbling', () => {
  const { doc, sent } = listen(`
    <header data-track-surface="product_block"><section data-track-surface="hero">
      <div data-part="github-star"><a href="${repoUrl}">Star the project</a></div>
    </section></header>
  `);
  const link = getByText(doc.body, 'Star the project');
  link.addEventListener('click', (event) => event.stopPropagation());
  activate(link);
  expect(sent).toEqual([{ ...outbound, surface: 'hero', link_kind: 'star' }]);
});

it('uses the current page path when the closest marker is invalid', () => {
  const { doc, sent } = listen(`
    <main data-track-surface="hero"><a href="${repoUrl}" data-track-surface="invalid">Source</a></main>
  `);
  // Client navigation changes the path without replacing the listener or the link.
  const current = location.href;
  try {
    for (const path of ['/docs/reference/', '/blog/releases/']) {
      history.replaceState(null, '', path);
      follow(doc, 'Source');
    }
  } finally {
    history.replaceState(null, '', current);
  }
  expect(sent).toEqual([
    { ...outbound, surface: 'docs' },
    { ...outbound, surface: 'blog' },
  ]);
});

it('reports a middle click once and ignores a right click', () => {
  const { doc, sent } = listen(`<a href="${repoUrl}/releases/tag/v1">Release v1</a>`);
  const link = getByText(doc.body, 'Release v1');
  activate(link, 'auxclick', 2);
  expect(sent).toEqual([]);
  const event = activate(link, 'auxclick', 1);
  expect(sent).toEqual([outbound]);
  expect(event.defaultPrevented).toBe(false);
});

it.each([
  ['another repository', `${repoUrl}-other`],
  ['a GitHub profile', 'https://github.com/someone'],
  ['a lookalike host', 'https://github.com.example.test/steamfield/openstudio'],
  ['a release asset', `${repoUrl}/releases/download/v1/openstudio.zip`],
  ['a latest-release asset', `${repoUrl}/releases/latest/download/openstudio.zip`],
  ['an unparsable URL', 'https://['],
])('ignores %s', (_kind, href) => {
  const { doc, sent } = listen(`<a href="${href}">Link</a>`);
  follow(doc, 'Link');
  expect(sent).toEqual([]);
});

it('registers once per document and reports links added afterward', () => {
  const { doc, sent } = listen('');
  watchOutboundClicks(doc, (props) => sent.push(props));
  doc.body.innerHTML = `<a href="${repoUrl}/blob/main/README.md">Source</a>`;
  follow(doc, 'Source');
  expect(sent).toEqual([outbound]);
});

it('reports the same editor entry for the app root and a find-data link', () => {
  const { doc, sent } = listen(
    `
    <section data-track-surface="hero">
      <a href="/app">Editor</a>
      <a href="/app/">Open the editor</a>
      <a href="/app/#/new/find?q=x">Find data</a>
    </section>
  `,
    watchEditorEntries,
  );
  for (const name of ['Editor', 'Open the editor', 'Find data']) {
    expect(follow(doc, name).defaultPrevented).toBe(false);
  }
  const props = { ...editor, surface: 'hero' };
  expect(sent).toEqual([props, props, props]);
});

it('ignores similar paths and links to an editor on another origin', () => {
  const { doc, sent } = listen(
    `
    <a href="/apps-list">Apps</a>
    <a href="https://elsewhere.test/app/">Another editor</a>
  `,
    watchEditorEntries,
  );
  follow(doc, 'Apps');
  follow(doc, 'Another editor');
  expect(sent).toEqual([]);
});

it('reports editor middle clicks once even with both watchers registered', () => {
  const { doc, sent } = listen('<a href="/app/">Editor</a>');
  watchEditorEntries(doc, (props) => sent.push(props));
  watchEditorEntries(doc, (props) => sent.push(props));
  const link = getByText(doc.body, 'Editor');
  activate(link, 'auxclick', 2);
  expect(sent).toEqual([]);
  activate(link, 'auxclick', 1);
  expect(sent).toEqual([editor]);
});
