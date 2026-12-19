import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { v1Fixture } from '../../test/fixtures/v1-fixtures';
import { newProject, parseProject, serializeProject, updateSpec } from '../project';
import { chartOf, type SupportedSpec } from '../spec-kind';

/**
 * Every note, in the base chart and in each breakpoint override, comes back
 * with a usable id however the project arrives: a plain spec, a version 1 or 2
 * file, a new project or an edited spec.
 */

function note(text: string, id?: string): Annotation {
  return { type: 'text', x: '2021-01-01', y: 300, text, ...(id === undefined ? {} : { id }) };
}

/** The revenue chart with `base` notes and `compact` notes in its phone override. */
function annotated(base: Annotation[], compact: Annotation[]): ChartSpec {
  return {
    ...structuredClone(revenueSpec),
    annotations: base,
    overrides: { compact: { annotations: compact } },
  } as ChartSpec;
}

/** The base and compact note ids of `spec`. */
function noteIds(spec: SupportedSpec) {
  const chart = chartOf(spec);
  return {
    base: chart?.annotations?.map(({ id }) => id),
    compact: chart?.overrides?.compact?.annotations?.map(({ id }) => id),
  };
}

/** The file text `spec` arrives in for each way of saving it. */
const SAVED_AS = {
  'a plain spec': (spec: ChartSpec) => JSON.stringify(spec),
  'a version 1 file': (spec: ChartSpec) =>
    JSON.stringify({ ...structuredClone(v1Fixture('line').value), spec }),
  'a version 2 file': (spec: ChartSpec) => JSON.stringify({ ...newProject(revenueSpec), spec }),
};

describe('annotation ids on reading a project', () => {
  it.each(Object.entries(SAVED_AS))(
    'gives a phone-override note without an id its own id in %s',
    (_name, save) => {
      const spec = annotated([note('Peak')], [note('Peak on phones')]);
      expect(noteIds(parseProject(save(spec)).spec)).toEqual({
        base: ['annotation-1'],
        compact: ['annotation-2'],
      });
    },
  );

  it.each(Object.entries(SAVED_AS))(
    'repairs empty and repeated override ids in %s',
    (_name, save) => {
      const spec = annotated(
        [note('Peak', 'peak')],
        [note('Blank', ''), note('Twin', 'twin'), note('Twin again', 'twin'), note('Peak', 'peak')],
      );
      expect(noteIds(parseProject(save(spec)).spec)).toEqual({
        base: ['peak'],
        compact: ['annotation-1', 'annotation-2', 'annotation-3', 'peak'],
      });
    },
  );

  it('keeps a version 2 file whose notes all have usable ids as it was', () => {
    const spec = annotated([note('Peak', 'peak')], [note('Peak', 'peak'), note('Dip', 'dip')]);
    const text = serializeProject({ ...newProject(revenueSpec), spec });
    expect(serializeProject(parseProject(text))).toBe(text);
  });
});

describe('annotation ids on new and edited specs', () => {
  it('gives every note a usable id in a new project', () => {
    const spec = annotated([note('Peak', '')], [note('Peak on phones')]);
    expect(noteIds(newProject(spec).spec)).toEqual({
      base: ['annotation-1'],
      compact: ['annotation-2'],
    });
  });

  it('gives every note a usable id after an edit, avoiding ids already saved', () => {
    const project = newProject(annotated([note('Peak', 'annotation-1')], []));
    const edited = annotated(
      [note('Peak', 'annotation-1'), note('Dip', 'dup'), note('Rise', 'dup')],
      [note('Peak on phones')],
    );
    expect(noteIds(updateSpec(project, edited).spec)).toEqual({
      base: ['annotation-1', 'annotation-2', 'annotation-3'],
      compact: ['annotation-4'],
    });
  });
});
