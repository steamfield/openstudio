import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry } from '../../../demo';
import { type DemoRenderOptions, describeDemo } from '../../../demo/test/describe-demo';
import { preferReducedMotion } from '../../../demo/test/landing-demo';
import '../../../styles/global.css';
import UseATheme from './UseATheme';
import { THEME_ID, THEME_SCRIPT, THEME_TITLE } from './use-a-theme';
import { uiFromCheckpoint } from './use-a-theme-ui';

beforeEach(() => page.viewport(1280, 900));
const CAPTIONS = THEME_SCRIPT.map(({ caption }) => caption);
const GROUP = `Walkthrough: ${THEME_TITLE}`;
function read(root: Element) {
  const panel = root.querySelector('fieldset[aria-label="Editor"]');
  if (!panel) throw new Error('No Editor panel');
  const undo = panel.querySelector('[aria-label="Undo"]');
  const description = undo?.getAttribute('aria-describedby');
  return {
    tab: panel.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
    rows: [...panel.querySelectorAll('tr[aria-selected]')].map((row) => ({
      name: row.getAttribute('aria-label'),
      selected: row.getAttribute('aria-selected'),
    })),
    modes: [...panel.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((input) => ({
      value: input.value,
      checked: input.checked,
    })),
    locale: panel.querySelector('[aria-label$="Output locale"]')?.textContent?.trim() ?? null,
    options: [...panel.querySelectorAll('[role="option"]')].map((option) => option.textContent),
    undo: description ? document.getElementById(description)?.textContent : null,
  };
}
function server() {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<UseATheme />);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}
async function mount({
  autoplay = false,
  label = THEME_ID,
  timing,
  script,
}: DemoRenderOptions = {}) {
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const wrapper = (auto: boolean) => (
    <>
      <UseATheme autoplay={auto} label={label} timing={timing} script={script} />
    </>
  );
  const rendered = await render(wrapper(autoplay));
  const root = page.getByRole('group', { name: GROUP, exact: true }).nth(index);
  const reset = async () => {
    const undo = root.getByRole('button', { name: 'Undo', exact: true });
    while (!(undo.element() as HTMLButtonElement).disabled) await undo.click();
    await root.getByRole('tab', { name: 'Refine', exact: true }).click();
  };
  return {
    root,
    unmount: rendered.unmount,
    read: () => read(root.element()),
    reset,
    seek: (index: number) =>
      root.getByRole('button', { name: CAPTIONS[index], exact: true }).click(),
    edit: async () => {
      await reset();
      await root.getByRole('tab', { name: 'Layout', exact: true }).click();
      await root.getByRole('row', { name: 'Wire', exact: true }).click();
    },
    rebuild: () => rendered.rerender(wrapper(!autoplay)),
  };
}
const rowState = (selected: string) =>
  [
    'Clarity',
    'Broadsheet',
    'Wire',
    'High contrast',
    'Record',
    'Weekly',
    'Atlas',
    'Ledger',
    'Bulletin',
  ].map((name) => ({
    name: `${name}${name === selected ? ' In use' : ''}`,
    selected: String(name === selected),
  }));
function edited() {
  return {
    ...server(),
    rows: rowState('Wire'),
    modes: [
      { value: 'off', checked: true },
      { value: 'force', checked: false },
      { value: 'auto', checked: false },
    ],
    locale: 'Theme default (English (United States))',
    undo: 'Apply theme “Wire”',
  };
}
describeDemo(demoEntry(THEME_ID), {
  script: THEME_SCRIPT,
  server,
  edited,
  captions: (view) =>
    view.root
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .map((button) => button.textContent ?? ''),
  render: mount,
});

describe('Use a theme', () => {
  it('applies every built-in theme with core’s exact Undo label and Undo restores the whole prior state', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.reset();
    await view.root.getByRole('tab', { name: 'Layout', exact: true }).click();
    for (const name of [
      'Broadsheet',
      'Wire',
      'High contrast',
      'Record',
      'Weekly',
      'Atlas',
      'Ledger',
      'Bulletin',
      'Clarity',
    ]) {
      if (name === 'Clarity')
        await view.root.getByRole('row', { name: 'Wire', exact: true }).click();
      const before = view.read();
      await view.root.getByRole('row', { name, exact: true }).click();
      expect(view.read()).toEqual({
        ...before,
        rows: rowState(name),
        undo: `Apply theme “${name}”`,
      });
      await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
      expect(view.read()).toEqual(before);
    }
  });
  it('each dark mode choice is checked, named in Undo and draws the chart in its theme', async () => {
    preferReducedMotion();
    const view = await mount();
    for (const [name, value] of [
      ['Dark', 'force'],
      ['Light', 'off'],
      ['Reader’s device', 'auto'],
    ]) {
      const before = view.read();
      await view.root
        .getByRole('radiogroup', { name: 'Dark mode' })
        .getByText(name, { exact: true })
        .click();
      expect(view.read()).toEqual({
        ...before,
        modes: before.modes.map((mode) => ({ value: mode.value, checked: mode.value === value })),
        undo: `Set dark mode to ${name}`,
      });
      const image = view.root.getByRole('region', { name: 'Chart', exact: true });
      await expect
        .poll(() =>
          [...image.element().querySelectorAll('svg')].map((svg) => svg.getAttribute('data-theme')),
        )
        .toEqual(
          value === 'force' ||
            (value === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)
            ? ['dark']
            : ['light'],
        );
    }
  });
  it('a locale formats the chart, and the theme default brings back core’s labels', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.root.getByRole('button', { name: /Output locale$/ }).click();
    await view.root.getByRole('option', { name: 'French (France)', exact: true }).click();
    expect(view.read()).toEqual({
      ...server(),
      locale: 'French (France)',
      undo: 'Set output locale to French (France)',
    });
    await expect.element(view.root.getByText('100,0', { exact: true }).last()).toBeVisible();
    // The theme default is checked against the French labels the step before left.
    await view.root.getByRole('button', { name: /Output locale$/ }).click();
    await view.root
      .getByRole('option', { name: 'Theme default (English (United States))', exact: true })
      .click();
    expect(view.read()).toEqual({
      ...server(),
      locale: 'Theme default (English (United States))',
      undo: 'Use the theme’s locale',
    });
    await expect.element(view.root.getByText('100.0', { exact: true }).last()).toBeVisible();
  });
  it('Edit themes leaves the walkthrough and the page where they are', async () => {
    preferReducedMotion();
    const view = await mount();
    const before = { state: view.read(), href: location.href };
    await view.root.getByRole('link', { name: 'Edit themes', exact: true }).click({ force: true });
    expect({ state: view.read(), href: location.href }).toEqual(before);
  });
  it('refuses unknown checkpoint keys and values instead of opening a wrong tab', () => {
    expect(uiFromCheckpoint()).toEqual({ tab: 'refine' });
    expect(uiFromCheckpoint({ step: 'visualize', tab: 'layout' })).toEqual({ tab: 'layout' });
    for (const ui of [{ tab: 'unknown' }, { step: 'publish' }, { unknown: 'layout' }] as Record<
      string,
      string
    >[])
      expect(() => uiFromCheckpoint(ui)).toThrow(/W12 checkpoint has unknown/);
  });
});
