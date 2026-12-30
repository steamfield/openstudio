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

it('only a highlight with a color can use explicit consent for that color', () => {
  const orange = { name: call.name, input: { values: ['Acme'], color: '#f80' } };
  const after = applyOk(bar, orange.name, orange.input).project;
  expect([
    colorEffect('Highlight Acme in orange.', orange, bar, after),
    colorEffect('Highlight Acme in #f80 and mute the others', orange, bar, after),
    colorEffect('Highlight Acme in orange.', call, bar, highlighted),
    colorEffect('Highlight Acme in orange. Leave other colors alone.', orange, bar, after),
  ]).toEqual([
    undefined,
    undefined,
    'This will mute the other bars.',
    'This will mute the other bars.',
  ]);
});

it('a series edit that removes value colors always needs review', () => {
  const before = applyOk(bar, 'colors.setByValue', { scheme: 'blue' }).project;
  const series = {
    name: 'colors.setSeriesColor',
    input: { ref: 'series:Acme', color: '#f80' },
  } as const;
  const after = applyOk(bar, series.name, series.input).project;
  expect(colorEffect('Make Acme orange', series, before, after)).toBe(
    'This will remove the value colors.',
  );
});

it('matches the requested mark and color inside a longer instruction', () => {
  const orange = { name: call.name, input: { values: ['Acme'], color: '#ff8800' } };
  const after = applyOk(bar, orange.name, orange.input).project;
  const review = 'This will mute the other bars.';
  expect(
    [
      'Add a source, highlight Acme in orange, mute the others and add a note.',
      'Highlight Acme in #f80 and add a source.',
      'Highlight Beta in orange and label Acme.',
      'Highlight Acme in blue.',
      'Highlight Acme in #f00.',
      'Do not highlight Acme in orange.',
      'Label Acme in orange and add a note.',
    ].map((words) => colorEffect(words, orange, bar, after)),
  ).toEqual([undefined, undefined, review, review, review, review, review]);
});
