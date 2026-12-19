import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry } from '../../../demo/registry';
import type { DemoRenderOptions } from '../../../demo/test/describe-demo';
import { describeDemo } from '../../../demo/test/describe-demo';
import { preferReducedMotion } from '../../../demo/test/landing-demo';
import '../../../styles/global.css';
import AskTheAssistant from './AskTheAssistant';
import { ASK_ID, ASK_SCRIPT, ASK_TITLE, BAR, REFUSAL, REQUESTS, SORT } from './ask-the-assistant';
import { chartDescription, firstReply, run } from './ask-the-assistant-project';

beforeEach(() => page.viewport(1280, 900));
const GROUP = `Walkthrough: ${ASK_TITLE}`;
function read(root: Element) {
  const panel = root.querySelector('section[aria-label="Assistant"]');
  if (!panel) throw new Error('Assistant panel missing');
  const undo = panel.querySelector('button[aria-label="Undo"]');
  const description = undo?.getAttribute('aria-describedby');
  return {
    transcript: panel.querySelector('[data-part="transcript"]')?.textContent ?? '',
    request: panel.querySelector('textarea')?.value,
    undo: description ? panel.querySelector(`[id="${description}"]`)?.textContent : null,
    chart: root.querySelector('section[aria-label*="company revenue"]')?.getAttribute('aria-label'),
    candidates: [...panel.querySelectorAll('figcaption')].map((node) => node.textContent),
    notice: panel.querySelector('output')?.textContent ?? '',
  };
}
function server(options = {}) {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<AskTheAssistant {...options} />);
  return read(root);
}
async function mount({ autoplay = false, label, timing, script }: DemoRenderOptions = {}) {
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const component = (auto: boolean) => (
    <>
      <AskTheAssistant autoplay={auto} label={label} timing={timing} script={script} />
    </>
  );
  const rendered = await render(component(autoplay));
  const root = page.getByRole('group', { name: GROUP, exact: true }).nth(index);
  const reset = () => root.getByRole('button', { name: 'Reset example', exact: true }).click();
  const send = async (text: string) => {
    await userEvent.fill(root.getByRole('textbox', { name: 'Request', exact: true }), text);
    await root.getByRole('button', { name: 'Send', exact: true }).click();
  };
  return {
    root,
    unmount: rendered.unmount,
    read: () => read(root.element()),
    reset,
    seek: (i: number) =>
      root.getByRole('button', { name: ASK_SCRIPT[i].caption, exact: true }).click(),
    edit: async () => {
      await reset();
      await send(REQUESTS[0]);
    },
    rebuild: () => rendered.rerender(component(!autoplay)),
    send,
  };
}
describeDemo(demoEntry(ASK_ID), {
  script: ASK_SCRIPT,
  server,
  edited: () => ({
    transcript:
      'You: Make this a bar chart sorted by value.✓What changedChange chart type to BarSort by Revenue, largest firstAssistant: The bars are sorted from largest to smallest.',
    request: '',
    undo: firstReply().undo,
    chart: chartDescription(firstReply().project),
    candidates: [],
    notice: '',
  }),
  act: async (step, root) => {
    if (step.kind !== 'paste') return false;
    await userEvent.fill(root.getByRole('textbox', { name: 'Request', exact: true }), step.text);
    return true;
  },
  captions: (view) =>
    view.root
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .map((node) => node.textContent ?? ''),
  render: mount,
});
describe('W15 assistant transcript', () => {
  it('refuses a highlight before a chart is chosen and leaves the sample untouched', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.reset();
    const before = view.read();
    await view.send(REQUESTS[1]);
    await expect
      .element(
        view.root.getByRole('region', { name: 'Assistant', exact: true }).getByRole('status'),
      )
      .toHaveTextContent('These settings apply to charts. Choose a chart type first.');
    expect(view.read()).toEqual({
      ...before,
      request: REQUESTS[1],
      notice: 'These settings apply to charts. Choose a chart type first.',
    });
  });
  it('groups type and sort as one reply, then Undo removes only the highlight reply', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.reset();
    await view.send(REQUESTS[0]);
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toHaveAccessibleDescription('Assistant: Change chart type to Bar');
    expect(view.read().chart).toBe(chartDescription(run([BAR, SORT]).project));
    await view.send(REQUESTS[1]);
    await expect
      .element(view.root.getByRole('list', { name: 'What changed' }).last())
      .toHaveTextContent('Highlight Amazon');
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toHaveAccessibleDescription('Assistant: Highlight Amazon');
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(view.read().chart).toBe(chartDescription(firstReply().project));
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(view.read().undo).toBe('Nothing to undo');
  });
  it('shows three real candidates and the editor refusal without changing the chart', async () => {
    preferReducedMotion();
    const view = await mount();
    const before = view.read().chart;
    expect(view.read().candidates).toEqual([
      'Compare company revenue',
      'Compare revenue in columns',
      'Compare revenue as dots',
    ]);
    await expect
      .element(view.root.getByText(`Assistant: ${REFUSAL}`, { exact: true }))
      .toBeVisible();
    await view.send('unknown request');
    await expect
      .element(
        view.root.getByRole('region', { name: 'Assistant', exact: true }).getByRole('status'),
      )
      .toHaveTextContent(
        'This demo plays the sample requests. Try your own request in the editor.',
      );
    expect({ chart: view.read().chart, undo: view.read().undo }).toEqual({
      chart: before,
      undo: 'Assistant: Change chart type to Bar',
    });
  });
});

// The final transcript leaves the first reply's sorted bars after Undo removes the highlight.
it.each([false, true])(
  'mounts the final sorted bars before Play, including phone reduced motion: %s',
  async (phone) => {
    if (phone) {
      await page.viewport(390, 844);
      preferReducedMotion();
    }
    const view = await mount();
    const chart = view.root.getByRole('region', { name: 'Chart', exact: true });
    const drawing = chart.getByRole('img');
    for (const name of ['Amazon', 'Apple', 'Microsoft']) {
      await expect.element(drawing.getByText(name, { exact: true })).toBeVisible();
    }
    const positions = ['Amazon', 'Apple', 'Microsoft'].map(
      (name) => drawing.getByText(name, { exact: true }).element().getBoundingClientRect().top,
    );
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(view.read().chart).toBe(chartDescription(firstReply().project));
    expect([...chart.element().querySelectorAll('img')]).toEqual([]);
    if (phone)
      expect(
        view.root.getByRole('img', { name: 'Demo pointer', includeHidden: true }).query(),
      ).toBeNull();
  },
);
