import { describe, expect, it } from 'vitest';
import { projectFileName } from './project-filename';

describe('projectFileName', () => {
  it.each([
    ['../Q3: Revenue / Costs?', 'q3-revenue-costs.studio.json'],
    ['Économie 日本', 'économie-日本.studio.json'],
    ['?!', 'chart.studio.json'],
    ['𠀀'.repeat(70), `${'𠀀'.repeat(60)}.studio.json`],
    [`${'a'.repeat(59)} and more`, `${'a'.repeat(59)}.studio.json`],
  ])('names a project titled %j %s', (title, name) => {
    expect(projectFileName(title)).toBe(name);
  });
});
