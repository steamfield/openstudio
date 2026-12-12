/** A landing harness with a zero-argument renderer and an island with no test-only props. */
import { within } from '@testing-library/dom';
import { useRef, useState } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  bindField,
  click,
  DemoControl,
  type DemoEntry,
  DemoPointer,
  type DemoStep,
  DraftField,
  type,
  UndoButton,
  useDemo,
  useDemoProject,
} from '../..';
import { playCalls } from '../../state/demo-history';
import { describeDemo, type LandingHarness, walkDemoAsReader } from '../describe-demo';
import { preferReducedMotion, walkScript } from '../landing-demo';
import { context, fieldCall, fieldValue, start } from './state';

const SCRIPT: readonly DemoStep[] = [
  click({ role: 'textbox', name: 'Title' }),
  type({ role: 'textbox', name: 'Title' }, 'Finish'),
  click({ role: 'button', name: 'Clear the draft', proxy: 'chart part' }),
];
const end = () =>
  playCalls(start(), [{ name: 'text.set', input: { key: 'title', text: 'Finish' } }], context());
const ENTRY: DemoEntry = {
  id: 'test/landing',
  kind: 'landing',
  island: 'LandingFixture',
  meta: async () => ({ title: 'Landing fixture', chapters: [] }),
};
function LandingFixture() {
  const root = useRef<HTMLElement>(null);
  const project = useDemoProject({ start, end, context, fieldCall, fieldValue });
  const player = useDemo(
    root,
    SCRIPT,
    {
      reset: project.reset,
      showEnd: project.showEnd,
      type: bindField(project, (element) => element.dataset.field ?? null),
    },
    { id: ENTRY.id },
  );
  return (
    <section ref={root} aria-label="Landing fixture">
      <button type="button" onClick={() => project.clearDraft()}>
        Clear the draft
      </button>
      <output aria-label="Project title">{fieldValue(project.project, 'title')}</output>
      <DraftField
        field="title"
        label="Title"
        value={fieldValue(project.project, 'title') ?? ''}
        draft={project.draftValue?.text ?? null}
        disabled={false}
        onDraft={(text) => project.draft('title', text)}
        onCommit={() => project.commit('title')}
      />
      <button type="button" onClick={project.reset}>
        Reset
      </button>
      <button
        type="button"
        onClick={() => project.apply({ name: 'text.set', input: { key: 'title', text: 'Reader' } })}
      >
        Edit
      </button>
      <UndoButton
        label={project.undoLabel}
        disabled={project.undoLabel === null}
        onUndo={project.undo}
      />
      <DemoControl player={player} />
      <DemoPointer player={player} />
    </section>
  );
}
function read(root: Element) {
  if (!(root instanceof HTMLElement)) throw new Error('Missing landing root');
  const query = within(root);
  return {
    project: query.getByLabelText('Project title').textContent,
    title: query.getByRole<HTMLInputElement>('textbox', { name: 'Title' }).value,
    undo: query.getByRole('button', { name: /^(Undo:|Nothing to undo)/ }).textContent,
  };
}
function server() {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<LandingFixture />);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}
const HARNESS: LandingHarness<ReturnType<typeof read>> = {
  script: SCRIPT,
  server,
  // Returning false leaves the reader walk to perform each ordinary step.
  act: async () => false,
  edited: () => ({ project: 'Reader', title: 'Reader', undo: 'Undo: Set the title to “Reader”' }),
  render: async (...args: []) => {
    expect(args).toEqual([]);
    const rendered = await render(<LandingFixture />);
    const root = page.getByRole('region', { name: 'Landing fixture', exact: true });
    return {
      root,
      read: () => read(root.element()),
      reset: () => root.getByRole('button', { name: 'Reset', exact: true }).click(),
      edit: () => root.getByRole('button', { name: 'Edit', exact: true }).click(),
      unmount: rendered.unmount,
    };
  },
};

describeDemo(ENTRY, HARNESS);

it('the reader walk clicks a scrolled target with the mouse', async () => {
  function ScrollingFixture() {
    const [gesture, setGesture] = useState('Waiting');
    return (
      <section aria-label="Reader scrolling fixture">
        <div style={{ height: 180, overflowY: 'auto', scrollBehavior: 'smooth' }}>
          <div style={{ height: 1200 }} />
          <button
            type="button"
            onClick={(event) => setGesture(event.detail > 0 ? 'Mouse' : 'Keyboard')}
          >
            Far target
          </button>
        </div>
        <output aria-label="Last gesture">{gesture}</output>
      </section>
    );
  }
  const view = await render(<ScrollingFixture />);
  const root = view.getByRole('region', { name: 'Reader scrolling fixture', exact: true });
  await expect.element(root).toBeVisible();
  const element = root.element();
  if (!(element instanceof HTMLElement)) throw new TypeError('A reader fixture must be HTML.');
  await walkScript(element, [click({ role: 'button', name: 'Far target' })]);
  await expect.poll(() => root.getByLabelText('Last gesture').element().textContent).toBe('Mouse');
});

it.each([
  {
    label: 'a no-op reset',
    noOpReset: true,
    roundTrip: false,
    skipEveryStep: false,
    failure: 'Reset must leave the server end state.',
  },
  {
    label: 'a type gesture claimed but never performed',
    noOpReset: false,
    roundTrip: false,
    skipEveryStep: false,
    failure: 'Reader actions must reach the server end state.',
  },
  {
    label: 'a round trip with every gesture skipped',
    noOpReset: true,
    roundTrip: true,
    skipEveryStep: true,
    failure: 'Reader actions must leave the server end state during the walk.',
  },
])('rejects $label', async ({ noOpReset, roundTrip, skipEveryStep, failure }) => {
  preferReducedMotion();
  const view = await HARNESS.render();
  await expect(
    walkDemoAsReader(
      ENTRY,
      {
        ...HARNESS,
        roundTrip,
        act: async (step) => skipEveryStep || step.kind === 'type',
      },
      {
        ...view,
        reset: noOpReset ? async () => {} : view.reset,
      },
    ),
  ).rejects.toThrowError(failure);
});
