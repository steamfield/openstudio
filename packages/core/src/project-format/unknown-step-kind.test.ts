import { describe, expect, it } from 'vitest';
import { v1Fixture } from '../../test/fixtures/v1-fixtures';
import { ProjectFormatError } from '../errors';
import { parseEnvelope } from './parse';
import { APP_VERSION, NewerProjectError } from './version';

/** A recipe step of a kind this build does not read, refused by who wrote the file. */

const line = v1Fixture('line').value;

const unknownStep = { id: 'later', owner: 'data', kind: 'derive', transform: {} };

function savedBy(writtenBy: string): unknown {
  return {
    format: 'openchart-studio',
    version: 2,
    writtenBy,
    chartType: 'line',
    spec: line.spec,
    source: line.source,
    sourceKey: line.sourceKey,
    sourceFields: line.sourceFields,
    recipe: [unknownStep],
  };
}

function refusal(value: unknown): Error {
  try {
    parseEnvelope(value);
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
  throw new Error('parseEnvelope accepted the value.');
}

describe('project format: a step kind this build does not read', () => {
  it('asks for an update when a newer build wrote the file', () => {
    const error = refusal(savedBy('99.0.0'));
    expect(error).toBeInstanceOf(NewerProjectError);
    expect(error.message).toBe('Saved by OpenStudio 99.0.0. Update this install to open it.');
  });

  it('names the kind when this build or an older one wrote the file', () => {
    for (const writtenBy of [APP_VERSION, '0.0.1']) {
      const error = refusal(savedBy(writtenBy));
      expect(error).not.toBeInstanceOf(NewerProjectError);
      expect(error).toBeInstanceOf(ProjectFormatError);
      expect(error.message).toBe('The recipe has a step of unknown kind “derive”.');
    }
  });

  it('names the kind when the writer is not a version number', () => {
    const error = refusal(savedBy('dev'));
    expect(error).not.toBeInstanceOf(NewerProjectError);
    expect(error.message).toBe('The recipe has a step of unknown kind “derive”.');
  });

  it('compares versions by number, so 0.10.0 is newer than 0.9.0', () => {
    const [major, minor] = APP_VERSION.split('.').map(Number);
    const newer = `${major}.${(minor ?? 0) + 10}.0`;
    expect(refusal(savedBy(newer))).toBeInstanceOf(NewerProjectError);
  });

  it('still refuses a known kind with bad fields as an invalid recipe', () => {
    const value = savedBy('99.0.0') as { recipe: unknown[] };
    value.recipe = [{ id: 's', owner: 'data', kind: 'sort', by: [] }];
    const error = refusal(value);
    expect(error).not.toBeInstanceOf(NewerProjectError);
    expect(error.message).toBe(`The project's "recipe" field must be a list of recipe steps.`);
  });
});
