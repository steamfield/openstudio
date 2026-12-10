import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart, diagnoseChart, validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { referencePatterns, revenueSpec } from '../../samples/patterns';
import { newProject, type StudioProject, updateSpec } from '../project';
import { withTheme } from '../theme/chart-theme';
import { applyOperation, applyOperations } from './apply';
import type { OperationCall, OperationContext } from './types';

/** Running operations: lookup, input, the operation's own rule, validation, all or nothing. */

const context: OperationContext = { now: () => 1_795_874_875_000, newId: () => 'id-1' };
const motionOff: OperationCall = { name: 'layout.setMotion', input: { choice: 'off' } };
const renameJobs: OperationCall = { name: 'document.rename', input: { title: 'Jobs' } };

/** `value` and everything inside it frozen, so any mutation throws. */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

function frozenProject(spec: ChartSpec | StudioProject['spec'] = revenueSpec): StudioProject {
  return deepFreeze(newProject(structuredClone(spec)));
}

function tableSpec(): StudioProject['spec'] {
  const spec = referencePatterns.find((pattern) => pattern.id === 'table')?.spec;
  if (!spec || !('type' in spec) || spec.type !== 'table') throw new Error('No table sample.');
  return spec;
}

describe('applying an operation', () => {
  it('labels a continuing edit against its original project while editing the present project', () => {
    const note: Annotation = { id: 'note', type: 'text', x: '2024-01-01', y: 1, text: 'Original' };
    const original = frozenProject({ ...revenueSpec, annotations: [note] });
    const present = updateSpec(original, {
      ...revenueSpec,
      chrome: { ...revenueSpec.chrome, title: 'Keep this title' },
      annotations: [{ ...note, text: 'Intermediate' }],
    });
    expect(
      applyOperation(
        present,
        {
          name: 'annotation.update',
          input: { ref: 'annotation:note', changes: { text: 'Final' } },
        },
        context,
        original,
      ),
    ).toEqual({
      ok: true,
      project: updateSpec(present, {
        ...present.spec,
        annotations: [{ ...note, text: 'Final' }],
      }),
      label: 'Edit the note “Original”',
    });
  });

  it('returns the changed project and the label', () => {
    const project = frozenProject();
    expect(applyOperation(project, motionOff, context)).toEqual({
      ok: true,
      project: updateSpec(project, { ...revenueSpec, animation: false }),
      label: 'Set motion to off',
    });
  });

  it('gives unknown for a name no operation has', () => {
    const result = applyOperation(frozenProject(), { name: 'layout.wobble', input: {} }, context);
    expect(result).toMatchObject({ ok: false, reason: 'unknown' });
    expect(result.ok === false && result.message).toContain('layout.wobble');
  });

  it.each([
    ['a value outside the choices', { choice: 'wobbly' }],
    ['a missing field', {}],
    ['no input object', null],
  ])('gives input naming the field for %s', (_name, input) => {
    const result = applyOperation(frozenProject(), { name: 'layout.setMotion', input }, context);
    expect(result).toMatchObject({ ok: false, reason: 'input' });
    expect(result.ok === false && result.message).toContain('choice');
  });

  it('gives refused with the operation’s sentence when its own rule refuses', () => {
    expect(applyOperation(frozenProject(tableSpec()), motionOff, context)).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Motion applies to charts. Choose a chart type first.',
    });
  });

  it('gives invalid with the engine’s messages when the result does not validate', () => {
    const broken = {
      ...revenueSpec,
      encoding: {
        ...revenueSpec.encoding,
        x: { field: 'missingYear', type: 'temporal' },
        y: { field: 'missingRevenue', type: 'quantitative' },
      },
    } as ChartSpec;
    const expected = validateSpec({ ...broken, chrome: { ...broken.chrome, title: 'Jobs' } });
    expect(expected.errors.length).toBeGreaterThan(1);
    expect(applyOperation(frozenProject(broken), renameJobs, context)).toEqual({
      ok: false,
      reason: 'invalid',
      message: expected.errors.map((error) => error.message).join('\n'),
    });
  });

  it('gives invalid with the size message for a project over 20 MB', () => {
    const project = deepFreeze({
      ...newProject(structuredClone(revenueSpec)),
      source: [{ note: 'x'.repeat(20_000_001) }],
    });
    expect(applyOperation(project, renameJobs, context)).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'This project exceeds 20 MB. Reduce the source data before saving.',
    });
  });
});

describe('applying an operation that throws a bug', () => {
  it('gives unexpected with a fixed sentence and keeps the TypeError as the cause', () => {
    // A project with no spec makes the operation's own code throw a TypeError.
    const broken = { ...frozenProject(), spec: null } as unknown as StudioProject;
    const result = applyOperation(broken, motionOff, context);
    expect(result).toEqual({
      ok: false,
      reason: 'unexpected',
      message:
        "That change didn't work. Your chart is unchanged. If it keeps failing, download the project, then reload.",
    });
    expect(result.ok === false && result.cause).toBeInstanceOf(TypeError);
  });
});

describe('applying a list of operations', () => {
  it('applies every call as one change with the first call’s label', () => {
    const project = frozenProject();
    const expected = updateSpec(project, {
      ...revenueSpec,
      animation: false,
      chrome: { ...revenueSpec.chrome, title: 'Jobs' },
    });
    expect(applyOperations(project, [motionOff, renameJobs], context)).toEqual({
      ok: true,
      project: expected,
      label: 'Set motion to off',
    });
  });

  it('uses the given label for the whole change', () => {
    const result = applyOperations(frozenProject(), [motionOff, renameJobs], context, 'Tidy up');
    expect(result).toMatchObject({ ok: true, label: 'Tidy up' });
  });

  it('returns the first failure and no partial project', () => {
    const result = applyOperations(
      frozenProject(),
      [motionOff, { name: 'layout.wobble', input: {} }, renameJobs],
      context,
    );
    expect(result).toMatchObject({ ok: false, reason: 'unknown' });
    expect(result).not.toHaveProperty('project');
  });
});

describe('theme references across operations', () => {
  const theme = {
    id: 'herald',
    name: 'Herald',
    config: { fonts: { sizes: { axisTick: 8 } } },
    footer: { attribution: false },
  };
  const project = deepFreeze({
    ...withTheme(newProject(revenueSpec), theme),
    theme: { ref: { id: 'herald', name: 'Herald' }, darkMode: 'force', future: true },
  });

  it('drops the ref after Publish changes axis typography and keeps other theme fields', () => {
    const layout = compileChart(project.spec, { width: 640, height: 480 });
    if (!('mark' in project.spec)) throw new Error('Expected chart');
    const patch = diagnoseChart(project.spec, layout).find(
      ({ code }) => code === 'type.small-axis',
    )?.fix;
    if (!patch) throw new Error('Missing small-axis fix');
    expect(patch.label).toBe('Use 12px axis labels');
    const result = applyOperation(project, { name: 'publish.applyFix', input: { patch } }, context);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.project.theme).toEqual({ darkMode: 'force', future: true });
    expect(result.project.spec.theme).toEqual({ fonts: { sizes: { axisTick: 12 } } });
  });

  it('keeps the ref after a motion-only operation', () => {
    expect(applyOperation(project, motionOff, context)).toEqual({
      ok: true,
      project: { ...project, spec: { ...project.spec, animation: false } },
      label: 'Set motion to off',
    });
  });

  it('keeps the new ref when applying changed config with the same theme id', () => {
    const changed = {
      ...theme,
      name: 'Renamed Herald',
      config: { fonts: { sizes: { axisTick: 14 } } },
    };
    expect(
      applyOperation(project, { name: 'theme.apply', input: { theme: changed } }, context),
    ).toEqual({
      ok: true,
      project: {
        ...project,
        theme: { ...project.theme, ref: { id: 'herald', name: 'Renamed Herald' } },
        spec: { ...project.spec, theme: changed.config, watermark: false },
      },
      label: 'Apply theme “Renamed Herald”',
    });
  });
});
