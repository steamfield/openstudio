import Ajv2020 from 'ajv/dist/2020';
import { expect, test } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { choroplethProject } from '../../test/fixtures/map-geographies';
import { layoutToolSpecs } from '../assistant/tool-specs/layout';
import { assistantTools } from '../assistant/tools';
import { applyOperation } from '../operations/apply';
import { OperationInputError } from '../operations/types';
import { newProject, parseProject, serializeProject } from '../project';

const context = { now: () => 0, newId: () => 'height-test' };

test('saving and reopening charts and maps keeps a set height and its Auto reset', () => {
  for (const original of [newProject(revenueSpec), choroplethProject()]) {
    const set = applyOperation(
      original,
      { name: 'layout.setHeight', input: { height: 600 } },
      context,
    );
    if (!set.ok) throw new Error(set.message);
    expect(set.label).toBe('Set chart height');
    expect(set.project.spec).toEqual({ ...original.spec, height: 600 });
    const before = parseProject(serializeProject(original));
    const reopened = parseProject(serializeProject(set.project));
    expect(reopened).toEqual({ ...before, spec: { ...before.spec, height: 600 } });
    const reset = applyOperation(
      reopened,
      { name: 'layout.setHeight', input: { height: null } },
      context,
    );
    if (!reset.ok) throw new Error(reset.message);
    expect(reset.label).toBe('Reset chart height');
    expect(parseProject(serializeProject(reset.project))).toEqual(before);
  }
});

test('the assistant exposes height and its examples agree with the real operation', () => {
  const spec = layoutToolSpecs['layout.setHeight'];
  if (!spec) throw new Error('Height tool is missing');
  expect(assistantTools().find(({ operation }) => operation === 'layout.setHeight')).toEqual({
    name: 'layout_setHeight',
    operation: 'layout.setHeight',
    description: spec.description,
    input: spec.input,
  });
  const valid = new Ajv2020({ strict: true }).compile(spec.input);
  for (const input of spec.examples.accepted) {
    expect(valid(input)).toBe(true);
    const result = applyOperation(
      newProject(revenueSpec),
      { name: 'layout.setHeight', input },
      context,
    );
    if (!result.ok) throw new Error(result.message);
    const height =
      input !== null && typeof input === 'object' && 'height' in input ? input.height : undefined;
    expect(result.label).toBe(height === null ? 'Reset chart height' : 'Set chart height');
    expect(result.project.spec).toEqual({ ...revenueSpec, ...(height === null ? {} : { height }) });
  }
  for (const [input, message] of [
    [{ height: '600' }, '“height” must be a finite number.'],
    [{}, '“height” must be a finite number.'],
  ] as const) {
    expect(valid(input)).toBe(false);
    const refusal = applyOperation(
      newProject(revenueSpec),
      { name: 'layout.setHeight', input },
      context,
    );
    expect(refusal).toEqual({ ok: false, reason: 'input', message });
    if (refusal.ok) throw new Error('Expected an input refusal');
    expect(refusal.cause).toBeInstanceOf(OperationInputError);
  }
});
