import { describe, expect, it } from 'vitest';
import { thrownBy } from '../test/fixtures/thrown-and-frozen';
import { dataTable } from '../test/generate/tables-custom';
import { importDelimited } from './document';
import { ImportRefusedError, ProjectFormatError } from './errors';
import { parseProject } from './project';
import { ProjectUpgradeError } from './project-format/migrate-v1';
import { NewerProjectError } from './project-format/version';

describe('format refusals are typed', () => {
  it('a project with an invalid field is a ProjectFormatError', () => {
    const text = JSON.stringify({
      format: 'openchart-studio',
      version: 2,
      writtenBy: 7,
      // Keep these authored columns and their settings when reading the table.
      spec: {
        type: 'table',
        data: dataTable([{ a: 1 }]).rows,
        columns: [{ key: 'a', label: 'a' }],
      },
    });
    const error = thrownBy(() => parseProject(text));
    expect(error).toBeInstanceOf(ProjectFormatError);
    expect(error).not.toBeInstanceOf(ImportRefusedError);
    expect((error as Error).message).toBe(`The project's "writtenBy" field must be text.`);
  });

  it('too many rows and duplicate headings are ImportRefusedErrors', () => {
    const rows = Array.from({ length: 20_001 }, (_, index) => String(index)).join('\n');
    const tooMany = thrownBy(() => importDelimited(`n\n${rows}`));
    expect(tooMany).toBeInstanceOf(ImportRefusedError);
    expect((tooMany as Error).message).toBe('Studio accepts up to 20,000 rows.');
    const duplicate = thrownBy(() => importDelimited('a,a\n1,2'));
    expect(duplicate).toBeInstanceOf(ImportRefusedError);
  });

  it('a newer project and a failed upgrade are ProjectFormatErrors', () => {
    const newer = thrownBy(() =>
      parseProject(JSON.stringify({ format: 'openchart-studio', version: 6 })),
    );
    expect(newer).toBeInstanceOf(NewerProjectError);
    expect(newer).toBeInstanceOf(ProjectFormatError);
    const upgrade = new ProjectUpgradeError('the saved summary is invalid');
    expect(upgrade).toBeInstanceOf(ProjectFormatError);
  });
});
