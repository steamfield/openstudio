/** Consent depends on the author's request and how the real chart draws. */
import { applyOk } from '@openstudio/core/test/fixtures/operation-assertions';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, it } from 'vitest';
import { colorEffect } from './proposed-edit';

const bar = refineProject('bar');
const call = { name: 'colors.setHighlight', input: { values: ['Acme'] } } as const;
const highlighted = applyOk(bar, call.name, call.input).project;

it('review is required for an exclusion even after an explicit highlight', () => {
  expect(
    colorEffect(
      'Highlight Acme and mute the others. Do not change the other colors.',
      call,
      bar,
      highlighted,
    ),
  ).toBe('This will mute the other bars.');
});

it('an ambiguous instruction does not authorize muting even when it mentions highlighting', () => {
  expect(colorEffect('Could we highlight Acme?', call, bar, highlighted)).toBe(
    'This will mute the other bars.',
  );
});

it('a direct Highlight action only authorizes the name the author picked', () => {
  expect(
    ['Highlight Acme', 'Highlight Beta'].map((request) =>
      colorEffect(request, call, bar, highlighted),
    ),
  ).toEqual([undefined, 'This will mute the other bars.']);
});

it.each([
  ['Highlight Acme and dim the other bars.', undefined],
  ['Please highlight Acme, and fade the rest', undefined],
  ['Highlight Acme and mute Beta', 'This will mute the other bars.'],
  ['Highlight Acme and mute the others in the legend', 'This will mute the other bars.'],
])('%s', (request, effect) => {
  expect(colorEffect(request, call, bar, highlighted)).toBe(effect);
});

it('a color-only spec replacement cannot bypass review', () => {
  const replace = { name: 'document.replaceSpec', input: { spec: highlighted.spec } } as const;
  const after = applyOk(bar, replace.name, replace.input).project;
  expect(colorEffect('Make Acme orange', replace, bar, after)).toBe(
    'Other colors may change in light or dark mode.',
  );
});

it('an edit to the active highlight also checks for changes to muted marks', () => {
  const highlightColor = { name: 'colors.setHighlightColor', input: { color: '#f80' } } as const;
  const after = applyOk(highlighted, highlightColor.name, highlightColor.input).project;
  expect(
    colorEffect('Set the highlighted bar to orange', highlightColor, highlighted, after),
  ).toBeUndefined();
});
