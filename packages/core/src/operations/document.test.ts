import { describe, expect, it } from 'vitest';
import { chartProject } from '../../test/generate/charts';
import { type NamedHistory, recordOperation } from '../history';
import { newProject, type StudioProject, updateSpec } from '../project';
import { applyOperation } from './apply';
import type { OperationContext } from './types';

/** document.rename gives today's rename, and an unchanged title is no history step. */

const revenueSpec = chartProject('line', { title: 'Old title', refine: 0 }).spec;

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
    ['the same title', 'Old title', revenueSpec],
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

describe('document.replaceSpec theme references', () => {
  const project = {
    ...newProject(revenueSpec),
    theme: { ref: { id: 'herald', name: 'Herald' }, darkMode: 'force', future: true },
  };

  it('drops the reference after a JSON theme edit, retaining dark mode and unknown fields', () => {
    const spec = { ...project.spec, theme: { fonts: { family: 'Georgia' } } };
    expect(
      applyOperation(project, { name: 'document.replaceSpec', input: { spec } }, context),
    ).toEqual({
      ok: true,
      project: { ...updateSpec(project, spec), theme: { darkMode: 'force', future: true } },
      label: 'Edit the JSON',
    });
  });

  it('keeps the reference after a title-only JSON edit', () => {
    const spec = { ...project.spec, chrome: { ...project.spec.chrome, title: 'New title' } };
    expect(
      applyOperation(project, { name: 'document.replaceSpec', input: { spec } }, context),
    ).toEqual({ ok: true, project: updateSpec(project, spec), label: 'Edit the JSON' });
  });
});

it('accepts the v9 chart discriminator when editing JSON', () => {
  const project = newProject(revenueSpec);
  const spec = { ...project.spec, chrome: { ...project.spec.chrome, title: 'Revised' } };
  const input = { spec: { ...spec, type: 'chart' } };
  expect(applyOperation(project, { name: 'document.replaceSpec', input }, context)).toEqual({
    ok: true,
    project: updateSpec(project, spec),
    label: 'Edit the JSON',
  });
});
