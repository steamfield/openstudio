import { describe, expect, it } from 'vitest';
import { importDelimited } from './document';
import { tableProject } from './new-chart';
import { replaceSource } from './project';

const ids = () => {
  let id = 0;
  return () => String(++id);
};

describe('replaceSource percent columns', () => {
  it('marks a column that becomes percent', () => {
    const project = tableProject(importDelimited('place,rate\nA,10\nB,20', ids()));
    expect(project.sourceFields?.rate).toEqual({ type: 'number' });
    const replaced = replaceSource(project, importDelimited('place,rate\nA,12%\nB,25%', ids()), {});
    expect(replaced.sourceFields?.rate).toEqual({ type: 'number', representation: 'percent' });
  });

  it('clears the mark on a column that stops being percent', () => {
    const project = tableProject(importDelimited('place,rate\nA,10%\nB,20%', ids()));
    expect(project.sourceFields?.rate).toEqual({ type: 'number', representation: 'percent' });
    const replaced = replaceSource(project, importDelimited('place,rate\nA,12\nB,25', ids()), {});
    expect(replaced.sourceFields?.rate).toEqual({ type: 'number' });
  });
});
