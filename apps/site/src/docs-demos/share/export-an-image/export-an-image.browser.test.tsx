import { beforeEach, describe, expect, it } from 'vitest';
import { type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry } from '../../../demo';
import { type DemoRenderOptions, describeDemo } from '../../../demo/test/describe-demo';
import { preferReducedMotion } from '../../../demo/test/landing-demo';
import { chartSvg } from '../../../test/chart-svg';
import '../../../styles/global.css';
import { read, server } from '../../../test/share-panel';
import Component from './ExportAnImage';
import { ID, SCRIPT, TITLE } from './export-an-image';

beforeEach(() => page.viewport(1280, 900));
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
  return server(<Component />).map((control) =>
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
    <>
      <Component autoplay={auto} label={label} timing={timing} script={script} />
    </>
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
  server: () => server(<Component />),
  render: mount,
  edited: () => editedState(),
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
    expect(view.read()).toEqual(server(<Component />));
    await view.reset();
    await view.root.getByRole('link', { name: 'Publish', exact: true }).click();
    await expect.element(view.root.getByRole('radio', { name: 'PNG', exact: true })).toBeChecked();
    await view.root
      .getByRole('radiogroup', { name: 'Format' })
      .getByText('SVG', { exact: true })
      .click();
    const chart = view.root.getByRole('region', { name: 'Chart', exact: true });
    const preview = () => {
      const svg = chartSvg(chart.getByRole('img').element());
      return {
        width: svg.viewBox.baseVal.width,
        height: svg.viewBox.baseVal.height,
        title:
          chart.getByText('More trips each year', { exact: true }).query()?.textContent ?? null,
      };
    };
    await expect.element(chart.getByText('More trips each year', { exact: true })).toBeVisible();
    await view.root.getByRole('button', { name: /Size$/ }).click();
    await view.root.getByRole('option', { name: /^Social card/ }).click();
    await expect.poll(preview).toEqual({ width: 1200, height: 630, title: 'More trips each year' });
    await view.root.getByText('Chart only, without title and footer', { exact: true }).click();
    await expect.poll(preview).toEqual({ width: 1200, height: 630, title: null });
    await view.root.getByRole('button', { name: /Size$/ }).click();
    await view.root.getByRole('option', { name: /^Square/ }).click();
    await expect.poll(preview).toEqual({ width: 1080, height: 1080, title: null });
    await view.root.getByRole('button', { name: /Size$/ }).click();
    await view.root.getByRole('option', { name: /^Social card/ }).click();
    expect(view.read()).toEqual(server(<Component />));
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
