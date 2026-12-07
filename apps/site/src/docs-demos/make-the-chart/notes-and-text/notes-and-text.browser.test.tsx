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
import { preferReducedMotion, walkScript } from '../../../demo/test/landing-demo';
import { NOTE_FIRST_TEXT, NOTE_TEXT } from '../../../landing/annotate';
import { demoContext, staticSvg } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import NotesAndText from './NotesAndText';
import {
  CHART_TITLE,
  DESCRIPTION,
  END_CALLS,
  END_UI,
  NOTES_ID,
  NOTES_SCRIPT,
  NOTES_TITLE,
  SOURCE,
} from './notes-and-text';
import { start, stillAlt } from './notes-and-text-project';

beforeEach(() => page.viewport(1280, 900));
const CAPTIONS = NOTES_SCRIPT.map((chapter) => chapter.caption);
const GROUP = `Walkthrough: ${NOTES_TITLE}`;
const STILLS: ChapterStill[] = NOTES_SCRIPT.map((_, chapter) => {
  const checkpoint = chapterResult(NOTES_SCRIPT, { calls: END_CALLS, ui: END_UI }, chapter);
  const p = playCalls(start(), checkpoint.calls, demoContext(NOTES_ID)).project;
  const draw = (width: number) =>
    `data:image/svg+xml,${encodeURIComponent(staticSvg(p, { width, idPrefix: `notes-test-${chapter}-${width}` }))}`;
  return { chapter, alt: stillAlt(p), narrow: draw(335), wide: draw(560) };
});
function read(root: Element) {
  const panel = root.querySelector('fieldset[aria-label="Editor"]');
  if (!panel) throw new Error('No Editor panel');
  const undo = panel.querySelector('[aria-label="Undo"]');
  const description = undo?.getAttribute('aria-describedby');
  return {
    undo: description ? (document.getElementById(description)?.textContent ?? null) : null,
    fields: [...panel.querySelectorAll<HTMLInputElement>('[data-field]')].map((e) => ({
      field: e.dataset.field,
      value: e.value,
    })),
    tool: [...panel.querySelectorAll('[aria-pressed="true"]')].map((e) => e.textContent),
    phone: panel.querySelector('[aria-haspopup="listbox"]')?.getAttribute('aria-label') ?? null,
  };
}
function server() {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<NotesAndText />);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}
async function reset(root: Locator) {
  for (const name of ['Text', 'Range', 'Line']) {
    const tool = root
      .getByRole('group', { name: 'Add a note' })
      .getByRole('button', { name, exact: true });
    if (tool.element().getAttribute('aria-pressed') === 'true') await tool.click();
  }
  const undo = root.getByRole('button', { name: 'Undo', exact: true });
  while (!(undo.element() as HTMLButtonElement).disabled) await undo.click();
}
async function mount({
  autoplay = false,
  label = NOTES_ID,
  timing,
  script,
}: DemoRenderOptions = {}) {
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const wrapper = (auto: boolean) => (
    <div {...{ [STILLS_ATTRIBUTE]: JSON.stringify(STILLS) }}>
      <NotesAndText autoplay={auto} label={label} timing={timing} script={script} />
    </div>
  );
  const rendered = await render(wrapper(autoplay));
  const root = page.getByRole('group', { name: GROUP, exact: true }).nth(index);
  return {
    root,
    unmount: rendered.unmount,
    read: () => read(root.element()),
    reset: () => reset(root),
    seek: (index: number) =>
      root.getByRole('button', { name: CAPTIONS[index], exact: true }).click(),
    edit: async () => {
      await reset(root);
      await userEvent.fill(
        root.getByRole('textbox', { name: 'Title', exact: true }),
        'Revenue explained',
      );
      await userEvent.keyboard('{Enter}');
    },
    rebuild: () => rendered.rerender(wrapper(!autoplay)),
  };
}
function edited() {
  const p = start();
  const chrome = p.spec.chrome;
  const value = (key: 'subtitle' | 'source') => {
    const v = chrome?.[key];
    return typeof v === 'string' ? v : (v?.text ?? '');
  };
  return {
    undo: 'Set the title to “Revenue explained”',
    fields: [
      { field: 'title', value: 'Revenue explained' },
      { field: 'subtitle', value: value('subtitle') },
      { field: 'source', value: value('source') },
    ],
    tool: [],
    phone: null,
  };
}
describeDemo(demoEntry(NOTES_ID), {
  script: NOTES_SCRIPT,
  server,
  edited,
  render: mount,
  act: async (step, root) => {
    if (step.kind !== 'drag') return false;
    await walkScript(root.element() as HTMLElement, [step]);
    return true;
  },
  still: {
    read: (view) => {
      const image = view.root.getByRole('img', { name: /^Line chart titled/ }).element();
      return image.getAttribute('aria-label') ?? image.getAttribute('alt');
    },
    fromState: (state) =>
      `Line chart titled “${state.fields.find((f) => f.field === 'title')?.value}”, note: ${state.fields.find((f) => f.field === 'note')?.value ?? 'none'}`,
  },
  captions: (view) =>
    view.root
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .map((e) => e.textContent ?? ''),
});
describe('Add notes and text', () => {
  it('shows the full authored text and exact core Undo label at every chapter result', async () => {
    preferReducedMotion();
    const view = await mount();
    const labels = [
      `Set the source to “${SOURCE}”`,
      `Set the source to “${SOURCE}”`,
      `Add the note “${NOTE_FIRST_TEXT}”`,
      `Edit the note “${NOTE_FIRST_TEXT}”`,
      `Move the note “${NOTE_TEXT}”`,
      `Show the note “${NOTE_TEXT}” on phones`,
      `Show the note “${NOTE_TEXT}” on phones`,
    ];
    for (let i = 0; i < CAPTIONS.length; i++) {
      await view.seek(i);
      expect(view.read()).toEqual({
        undo: labels[i],
        fields: [
          { field: 'title', value: CHART_TITLE },
          { field: 'subtitle', value: DESCRIPTION },
          { field: 'source', value: SOURCE },
          ...(i >= 2 ? [{ field: 'note', value: i === 2 ? NOTE_FIRST_TEXT : NOTE_TEXT }] : []),
        ],
        tool: i === 1 ? ['Text'] : i === 6 ? ['Line'] : [],
        phone:
          i >= 2 ? `${i >= 5 ? 'Keep on the chart' : 'Move to the numbered list'} On phones` : null,
      });
    }
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect
      .element(
        view.root.getByRole('button', { name: 'Move to the numbered list On phones', exact: true }),
      )
      .toBeVisible();
  });
});
