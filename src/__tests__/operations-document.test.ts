import { describe, expect, it } from 'vitest';
import { type NamedHistory, recordOperation } from '../core/history';
import { applyOperation } from '../core/operations/apply';
import type { OperationContext } from '../core/operations/types';
import { newProject, type StudioProject, updateSpec } from '../core/project';
import { revenueSpec } from '../samples/patterns';

/** document.rename gives today's rename, and an unchanged title is no history step. */

const context: OperationContext = { now: () => 0, newId: () => 'id-1' };

function rename(project: StudioProject, title: string) {
  return applyOperation(project, { name: 'document.rename', input: { title } }, context);
}

describe('document.rename', () => {
  it('sets the title text with a label that quotes it', () => {
    const project = newProject(revenueSpec);
    expect(rename(project, 'Jobs')).toEqual({
      ok: true,
      project: updateSpec(project, {
        ...revenueSpec,
        chrome: { ...revenueSpec.chrome, title: 'Jobs' },
      }),
      label: 'Rename to “Jobs”',
    });
  });

  it('names an empty title as clearing it', () => {
    const project = newProject(revenueSpec);
    expect(rename(project, '')).toEqual({
      ok: true,
      project: updateSpec(project, {
        ...revenueSpec,
        chrome: { ...revenueSpec.chrome, title: '' },
      }),
      label: 'Clear the title',
    });
  });

  it('keeps an object-form title’s other keys', () => {
    const styled = {
      ...revenueSpec,
      chrome: { ...revenueSpec.chrome, title: { text: 'Old', style: { color: '#0f766e' } } },
    };
    const result = rename(newProject(styled), 'Jobs');
    expect(result.ok && result.project.spec.chrome?.title).toEqual({
      text: 'Jobs',
      style: { color: '#0f766e' },
    });
  });

  it.each([
    ['the same title', revenueSpec.chrome?.title as string, revenueSpec],
    ['an empty title on a chart with none', '', { ...revenueSpec, chrome: {} }],
  ])('records nothing for %s', (_name, title, spec) => {
    const project = newProject(spec);
    const history: NamedHistory = { past: [], present: project, future: [] };
    const result = rename(project, title);
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.project).toEqual(project);
    expect(result.ok && recordOperation(history, result.project, result.label)).toBe(history);
  });

  it('names the field when the title is not text', () => {
    const result = applyOperation(
      newProject(revenueSpec),
      { name: 'document.rename', input: { title: 42 } },
      context,
    );
    expect(result).toMatchObject({ ok: false, reason: 'input' });
    expect(result.ok === false && result.message).toContain('title');
  });
});
