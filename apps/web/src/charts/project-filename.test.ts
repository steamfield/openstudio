import { describe, expect, it } from 'vitest';
import { projectFileName } from './project-filename';

describe('projectFileName', () => {
  it.each([
    ['../Q3: Revenue / Costs?', 'q3-revenue-costs.studio.json'],
    ['Économie 日本', 'économie-日本.studio.json'],
    ['?!', 'chart.studio.json'],
  ])('names a project titled %j %s', (title, name) => {
    expect(projectFileName(title)).toBe(name);
  });
});
