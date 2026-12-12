/**
 * Shared fixtures for the annotate demo's browser tests: the island, its Undo labels and the readers for the panel and chart.
 */

import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { type Locator, page } from 'vitest/browser';
import { demoStills, legendForEndLabels } from '../../../demo';
import { scrollTopTo } from '../../../demo/test/landing-demo';
import {
  ANNOTATE_PHONE_HEIGHT,
  ANNOTATE_STILL_SIZES,
  NOTE_FIRST_TEXT,
  NOTE_TEXT,
} from '../../../landing/annotate';
import { specFor, staticSvg } from '../../../lib/studio-demo';
import { AnnotateDemo } from './AnnotateDemo';
import { annotateEnd } from './annotate-states';
import { compactSpec } from './compact-spec';

export const MOVE_LABEL = `Undo: Move the note “${NOTE_TEXT}”`;

/** Every step of the script's end state, as Undo names them, last first. */
export const END_STEPS = [
  MOVE_LABEL,
  `Undo: Edit the note “${NOTE_FIRST_TEXT}”`,
  `Undo: Add the note “${NOTE_FIRST_TEXT}”`,
  'Undo: Highlight Amazon',
];

/** The build-time stills Annotate.astro inlines, from the same end state and sizes. */
export const STILLS = demoStills(ANNOTATE_STILL_SIZES.drawn).map(({ id, width, height }) => {
  const { project } = annotateEnd().history;
  const phoneProject = {
    ...project,
    spec: legendForEndLabels(compactSpec(specFor(project), ANNOTATE_PHONE_HEIGHT, null, null)),
  };
  return {
    id,
    svg: staticSvg(id === 'narrow' ? phoneProject : project, {
      width,
      height: id === 'narrow' ? ANNOTATE_PHONE_HEIGHT : height,
      idPrefix: `annotate-${id}`,
    }),
  };
});

/** The island with its real still, inside a named region, as the page places it. */
export function Island({ label }: { label: string }) {
  return (
    <section aria-label={label}>
      <AnnotateDemo>
        {STILLS.map(({ id, svg }) => (
          <div key={id} data-still={id} dangerouslySetInnerHTML={{ __html: svg }} />
        ))}
      </AnnotateDemo>
    </section>
  );
}

export function undoButton(island: Locator): Locator {
  return island.getByRole('button', { name: /^(Undo:|Nothing to undo)/ });
}

/** What the Annotate panel shows: pressed companies, the note's Text field and the Undo line. */
export function panelOf(island: Locator) {
  const panel = island.getByRole('region', { name: 'Annotate' });
  return {
    pressed: panel
      .getByRole('radio', { checked: true })
      .elements()
      .map((radio) =>
        radio instanceof HTMLInputElement ? radio.labels?.[0]?.textContent?.trim() : null,
      ),
    fields: panel
      .getByRole('textbox')
      .elements()
      .map((input) => {
        const field = input as HTMLInputElement;
        return `${field.labels?.[0]?.textContent}: ${field.value}`;
      }),
    undo: undoButton(island).element().textContent,
  };
}

/** The live chart in `island`, named by OpenChart. */
export function liveChart(island: Locator): Locator {
  return island.getByRole('img', { name: /^Line chart showing/ });
}

/** The note's text box relative to its chart's top left, rounded to whole pixels. */
export function notePlace(chart: Element, text: string): { left: number; top: number } {
  const note = page.elementLocator(chart).getByText(text, { exact: true }).element();
  const origin = chart.getBoundingClientRect();
  const box = note.getBoundingClientRect();
  return { left: Math.round(box.left - origin.left), top: Math.round(box.top - origin.top) };
}

/** Takes every step back with Undo, returning each label read before pressing it. */
export async function undoAll(island: Locator): Promise<string[]> {
  const labels: string[] = [];
  const undo = undoButton(island);
  while (!(undo.element() as HTMLButtonElement).disabled) {
    labels.push(undo.element().textContent ?? '');
    await undo.click();
  }
  return labels;
}

/** Positions the fields at the pin boundary without focusing or moving a control. */
export function scrollPanel(island: Locator, top = 240) {
  scrollTopTo(island.getByRole('region', { name: 'Annotate' }), top);
}

export function highlightOptions(island: Locator) {
  return island.getByRole('radiogroup', { name: 'Highlight', exact: true });
}
