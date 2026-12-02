/** Imports an accepted OpenData plan as one edit, including provenance and source credit. */
import type { ImportedData } from '../document';
import { checkDataOrigin } from '../project-format/data-origin';
import type { DataOrigin } from '../project-format/types';
import { callInput, defineOperation, readObject, readString } from './define';
import { OperationInputError } from './types';

export interface ImportOpenDataInput {
  imported: ImportedData;
  mapping: Record<string, string>;
  origin: DataOrigin;
  credit: { text: string; href: string };
}

function checkOrigin(value: unknown): asserts value is DataOrigin {
  checkDataOrigin(value);
}

/** Reuses data.replaceData's private parser without a circular import between operation modules. */
export function defineImportOpenData(
  readReplacement: (input: unknown) => Pick<ImportOpenDataInput, 'imported' | 'mapping'>,
) {
  function parse(input: unknown): ImportOpenDataInput {
    const replacement = readReplacement(input);
    const { origin } = readObject(input, []);
    checkOrigin(origin);
    const text = readString(input, ['credit', 'text']);
    const href = readString(input, ['credit', 'href']);
    for (const [name, value] of [
      ['text', text],
      ['href', href],
    ]) {
      if (!value.trim()) throw new OperationInputError(`“credit.${name}” must be non-empty text.`);
    }
    return { ...replacement, origin, credit: { text, href } };
  }

  return defineOperation({
    name: 'data.importOpenData',
    callInput: callInput<ImportOpenDataInput>(),
    parse,
    label: () => 'Use OpenData data',
    run: () => {
      throw new Error('Not implemented: data.importOpenData');
    },
  });
}
