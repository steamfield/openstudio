import { within } from '@testing-library/dom';
import { renderToString } from 'react-dom/server';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { type DemoRenderOptions, describeDemo } from '../describe-demo';
import { FixtureDemo } from './FixtureDemo';
import { CAPTIONS, ENTRY, SCRIPT } from './meta';

function read(root: Element) {
  if (!(root instanceof HTMLElement)) throw new TypeError('Expected an HTML island');
  const query = within(root);
  return {
    project: query.getByLabelText('Project text').textContent,
    panel: query.getByLabelText('Panel').textContent,
    fields: ['Title', 'Subtitle', 'Unmapped'].map((name) => {
      const input = query.getByRole<HTMLInputElement>('textbox', { name });
      return [name, input.value];
    }),
    undo: query.getByRole('button', { name: /^(Undo:|Nothing to undo)/ }).textContent,
  };
}
function server() {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<FixtureDemo />);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}
describeDemo(ENTRY, {
  script: SCRIPT,
  server,
  edited: (before) => ({
    ...before,
    project: JSON.stringify({ ...JSON.parse(before.project ?? '{}'), title: 'Reader title' }),
    undo: 'Undo: Set the title to “Reader title”',
    fields: before.fields.map(([name, value]) => [name, name === 'Title' ? 'Reader title' : value]),
  }),
  still: {
    read: (view) => view.root.getByLabelText('Still text').element().textContent,
    fromState: (state) =>
      JSON.stringify({
        title: state.fields.find(([name]) => name === 'Title')?.[1],
        subtitle: state.fields.find(([name]) => name === 'Subtitle')?.[1],
      }),
  },
  captions: (view) =>
    view.root
      .getByRole('navigation')
      .getByRole('button')
      .elements()
      .slice(2)
      .map((button) => button.textContent ?? ''),
  render: async ({
    autoplay = false,
    label = ENTRY.id,
    timing,
    script,
  }: DemoRenderOptions = {}) => {
    const rendered = await render(
      <FixtureDemo autoplay={autoplay} label={label} timing={timing} script={script} />,
    );
    const root = page.getByRole('region', { name: label, exact: true });
    return {
      root,
      unmount: rendered.unmount,
      read: () => read(root.element()),
      reset: () => root.getByRole('button', { name: 'Reset project', exact: true }).click(),
      seek: (i: number) => root.getByRole('button', { name: CAPTIONS[i], exact: true }).click(),
      edit: () => root.getByRole('button', { name: 'Use reader title', exact: true }).click(),
      rebuild: () =>
        rendered.rerender(<FixtureDemo autoplay={!autoplay} label={label} timing={timing} />),
    };
  },
});
