import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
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
import Component from './EmbedOnYourSite';
import { END_CALLS, END_UI, ID, SCRIPT, TITLE } from './embed-on-your-site';
import { start, stillAlt } from './embed-on-your-site-project';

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
  const undo = root.getByRole('button', { name: 'Undo', exact: true });
  while (!(undo.element() as HTMLButtonElement).disabled) await undo.click();
  await userEvent.fill(root.getByRole('textbox', { name: 'Site address', exact: true }), '');
  await root
    .getByRole('radiogroup', { name: 'Code' })
    .getByText('Responsive', { exact: true })
    .click();
}
function dataState() {
  return server().map((control) =>
    control.name === 'Site address'
      ? { ...control, value: '' }
      : control.role === 'pre'
        ? {
            ...control,
            name: control.name.replaceAll('https://example.com/charts', 'https://YOUR-SITE'),
          }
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
      await root.getByText('Get the data', { exact: true }).click();
    },
    rebuild: () => rendered.rerender(wrapper(!autoplay)),
  };
}
describeDemo(demoEntry(ID), {
  script: SCRIPT,
  server,
  render: mount,
  edited: () => dataState(),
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
  it('offers the sample columns with core’s Undo label and restores them through Undo', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.reset();
    await expect
      .element(view.root.getByRole('switch', { name: 'Get the data', exact: true }))
      .not.toBeChecked();
    await view.root.getByText('Get the data', { exact: true }).click();
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toHaveAccessibleDescription('Offer the Year and Trips columns in Get the data');
    expect(view.read()).toEqual(dataState());
    await view.root
      .getByRole('group', { name: 'Columns readers can download' })
      .getByText('Trips', { exact: true })
      .click();
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toHaveAccessibleDescription('Offer the Year column in Get the data');
    await expect
      .element(view.root.getByRole('checkbox', { name: 'Year', exact: true }))
      .toBeDisabled();
    await expect
      .element(view.root.getByRole('checkbox', { name: 'Trips', exact: true }))
      .not.toBeChecked();
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect
      .element(view.root.getByRole('checkbox', { name: 'Trips', exact: true }))
      .toBeChecked();
    await view.root.getByText('Get the data', { exact: true }).click();
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toHaveAccessibleDescription('Turn off Get the data');
    await expect
      .element(view.root.getByRole('group', { name: 'Columns readers can download' }))
      .not.toBeInTheDocument();
  });
});
