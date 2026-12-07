import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry, playCalls } from '../../../demo';
import {
  type ChapterStill,
  chapterResult,
  STILLS_ATTRIBUTE,
} from '../../../demo/react/WalkthroughIsland';
import { type DemoRenderOptions, describeDemo } from '../../../demo/test/describe-demo';
import { preferReducedMotion } from '../../../demo/test/landing-demo';
import { demoContext, staticSvg } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import Component from './ExportAnImage';
import { END_CALLS, END_UI, ID, SCRIPT, TITLE } from './export-an-image';
import { start, stillAlt } from './export-an-image-project';

beforeEach(() => page.viewport(1280, 900));
const STILLS: ChapterStill[] = SCRIPT.map((_, chapter) => {
  const checkpoint = chapterResult(SCRIPT, { calls: END_CALLS, ui: END_UI }, chapter);
  const project = playCalls(
    start(),
    checkpoint.calls,
    demoContext(ID, () => 1000),
  ).project;
  const draw = (width: number) =>
    `data:image/svg+xml,${encodeURIComponent(staticSvg(project, { width, idPrefix: `share-${chapter}-${width}` }))}`;
  return { chapter, alt: stillAlt(), narrow: draw(335), wide: draw(560) };
});
function read(root: Element) {
  const panel = root.querySelector('fieldset[aria-label="Editor"]');
  if (!panel) throw new Error('No Editor panel');
  return [...panel.querySelectorAll<HTMLElement>('h3,a[href],button,input,pre')].map((element) => {
    const input = element instanceof HTMLInputElement;
    const described = element.getAttribute('aria-describedby');
    return {
      role: element.getAttribute('role') ?? (input ? element.type : element.tagName.toLowerCase()),
      name: (
        element.getAttribute('aria-label') ??
        (input ? element.labels?.[0]?.textContent : element.textContent) ??
        ''
      ).trim(),
      value: described
        ? document.getElementById(described)?.textContent
        : input
          ? ['radio', 'checkbox'].includes(element.type)
            ? element.checked
            : element.value
          : (element.getAttribute('aria-current') ?? element.getAttribute('aria-expanded') ?? ''),
    };
  });
}
function server() {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<Component />);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}
async function reset(root: Locator) {
  await root.getByRole('link', { name: 'Publish', exact: true }).click();
  await root.getByRole('radiogroup', { name: 'Format' }).getByText('PNG', { exact: true }).click();
  await root.getByRole('button', { name: /Size$/ }).click();
  await root.getByRole('option', { name: 'Chart size', exact: true }).click();
  const checkbox = root.getByRole('checkbox', {
    name: 'Chart only, without title and footer',
    exact: true,
  });
  if ((checkbox.element() as HTMLInputElement).checked)
    await root.getByText('Chart only, without title and footer', { exact: true }).click();
  await root.getByRole('link', { name: 'Visualize', exact: true }).click();
}
function editedState() {
  return server().map((control) =>
    control.role === 'radio' && control.name === 'PNG'
      ? { ...control, value: true }
      : control.role === 'radio' && control.name === 'SVG'
        ? { ...control, value: false }
        : control.name === 'Social card Size'
          ? { ...control, name: 'Chart size Size' }
          : control.name === 'Chart only, without title and footer'
            ? { ...control, value: false }
            : control,
  );
}

async function mount({ autoplay = false, label = ID, timing, script }: DemoRenderOptions = {}) {
  const group = `Walkthrough: ${TITLE}`;
  const index = page.getByRole('group', { name: group, exact: true }).elements().length;
  const wrapper = (auto: boolean) => (
    <div {...{ [STILLS_ATTRIBUTE]: JSON.stringify(STILLS) }}>
      <Component autoplay={auto} label={label} timing={timing} script={script} />
    </div>
  );
  const rendered = await render(wrapper(autoplay));
  const root = page.getByRole('group', { name: group, exact: true }).nth(index);
  return {
    root,
    read: () => read(root.element()),
    unmount: rendered.unmount,
    reset: () => reset(root),
    seek: (index: number) =>
      root.getByRole('button', { name: SCRIPT[index].caption, exact: true }).click(),
    edit: async () => {
      await reset(root);
      await root.getByRole('link', { name: 'Publish', exact: true }).click();
    },
    rebuild: () => rendered.rerender(wrapper(!autoplay)),
  };
}
describeDemo(demoEntry(ID), {
  script: SCRIPT,
  server,
  render: mount,
  edited: () => editedState(),
  still: {
    read: (view) => {
      const image = view.root.getByRole('img', { name: stillAlt(), exact: true }).element();
      return image.getAttribute('aria-label') ?? image.getAttribute('alt');
    },
    fromState: () => stillAlt(),
  },
  captions: (view) =>
    view.root
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .map((button) => button.textContent ?? ''),
});
describe(TITLE, () => {
  it('keeps image settings outside Undo and restores them when you seek', async () => {
    preferReducedMotion();
    const view = await mount();
    expect(view.read()).toEqual(server());
    await view.reset();
    await view.root.getByRole('link', { name: 'Publish', exact: true }).click();
    await expect.element(view.root.getByRole('radio', { name: 'PNG', exact: true })).toBeChecked();
    await view.root
      .getByRole('radiogroup', { name: 'Format' })
      .getByText('SVG', { exact: true })
      .click();
    await view.root.getByRole('button', { name: /Size$/ }).click();
    await view.root.getByRole('option', { name: /^Social card/ }).click();
    await view.root.getByText('Chart only, without title and footer', { exact: true }).click();
    expect(view.read()).toEqual(server());
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toBeDisabled();
    await view.seek(1);
    await expect.element(view.root.getByRole('radio', { name: 'SVG', exact: true })).toBeChecked();
    await expect
      .element(view.root.getByRole('button', { name: 'Chart size Size', exact: true }))
      .toBeVisible();
    await expect
      .element(
        view.root.getByRole('checkbox', {
          name: 'Chart only, without title and footer',
          exact: true,
        }),
      )
      .not.toBeChecked();
  });
});
