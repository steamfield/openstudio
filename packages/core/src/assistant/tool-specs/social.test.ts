import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { describeToolAgreement } from '../../../test/tool-agreement';
import { operations } from '../../operations/registry';
import { OperationInputError, type OperationName } from '../../operations/types';
import { isPlainObject } from '../../project-format/fields';
import { SOCIAL_TARGETS } from '../../social-sizes';
import { SOCIAL_GROUP } from './index';

function validator(name: OperationName) {
  const spec = SOCIAL_GROUP[name];
  if (spec === undefined) throw new Error(`Missing tool spec for ${name}.`);
  return new Ajv2020({ strict: true, allErrors: true }).compile(spec.input);
}

function parserAccepts(name: OperationName, input: unknown): boolean {
  try {
    operations[name].parse(input);
    return true;
  } catch (cause) {
    if (cause instanceof OperationInputError) return false;
    throw cause;
  }
}

function withoutEachKey(input: unknown): unknown[] {
  if (!isPlainObject(input)) return [];
  return Object.keys(input).map((key) => {
    const { [key]: _omitted, ...kept } = input;
    return kept;
  });
}

describe('social tool specs', () => {
  it('exposes exactly the three size-specific calls', () => {
    expect(Object.keys(SOCIAL_GROUP).sort()).toEqual([
      'social.reset',
      'social.setLegendPosition',
      'social.setNoteOffset',
    ]);
  });

  describeToolAgreement('social group agreement', SOCIAL_GROUP);

  for (const name of Object.keys(SOCIAL_GROUP) as OperationName[]) {
    it(`${name}: an omitted field never makes the schema looser than parse`, () => {
      const validate = validator(name);
      const omitted = (SOCIAL_GROUP[name]?.examples.accepted ?? []).flatMap(withoutEachKey);
      expect(omitted.map((input) => !validate(input) || parserAccepts(name, input))).toEqual(
        omitted.map(() => true),
      );
    });
  }

  it('names every built-in size in full, so an agent can copy one without guessing', () => {
    const description = SOCIAL_GROUP['social.setNoteOffset']?.input.properties?.target?.description;
    expect(
      SOCIAL_TARGETS.filter((target) => !description?.includes(JSON.stringify(target))),
    ).toEqual([]);
  });

  it('accepts each built-in exactly and refuses one with its pixels or recipe changed', () => {
    const validate = validator('social.setLegendPosition');
    const call = (target: unknown) => validate({ target, position: 'bottom' });
    expect(SOCIAL_TARGETS.map(call)).toEqual(SOCIAL_TARGETS.map(() => true));
    expect(
      SOCIAL_TARGETS.flatMap((target) => [
        call({ ...target, width: target.width + 1 }),
        call({ ...target, height: target.height + 1 }),
        call({ ...target, recipe: 'custom-v1' }),
        call({ ...target, id: `custom:${'0'.repeat(8)}-0000-0000-0000-${'0'.repeat(12)}` }),
      ]),
    ).toEqual(SOCIAL_TARGETS.flatMap(() => [false, false, false, false]));
  });

  it('refuses a custom size outside 320 to 2400 pixels or with a padded name', () => {
    const validate = validator('social.setNoteOffset');
    const custom = {
      id: 'custom:0f8fad5b-d9cb-469f-a165-70867728950e',
      name: 'Banner',
      width: 1600,
      height: 900,
      recipe: 'custom-v1',
    };
    const call = (target: unknown) => validate({ target, annotationId: 'peak', dx: 1, dy: 2 });
    expect(
      [
        custom,
        { ...custom, width: 319 },
        { ...custom, height: 2401 },
        { ...custom, width: 1600.5 },
        { ...custom, name: ' Banner' },
        { ...custom, name: 'Wide  banner' },
        { ...custom, name: '' },
      ].map(call),
    ).toEqual([true, false, false, false, false, false, false]);
  });
});
