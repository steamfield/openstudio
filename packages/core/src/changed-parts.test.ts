/** Two versions of a chart name the parts that differ. */
import { expect, it } from 'vitest';
import { okResult, run } from '../test/fixtures/operation-assertions';
import { rates } from '../test/fixtures/phase-3-projects';
import { changedParts, isChartPart } from './changed-parts';
import { newProject } from './project';

const start = newProject(rates);

it('names the title and the alt text, and nothing else, after both were edited', () => {
  const retitled = okResult(run(start, 'document.rename', { title: 'Rates fell' })).project;
  const described = okResult(run(retitled, 'text.setAltText', { text: 'A falling line' })).project;
  expect(changedParts(start, described)).toEqual(['title', 'alt']);
});

it('ignores which build wrote the file', () => {
  expect(changedParts(start, { ...start, writtenBy: '9.9.9' })).toEqual([]);
});

it('knows its own names and any note', () => {
  expect(['title', 'axis:x', 'note:annotation-2'].every(isChartPart)).toBe(true);
  expect(['axis', 'note:', 'chrome:title', ''].some(isChartPart)).toBe(false);
});
