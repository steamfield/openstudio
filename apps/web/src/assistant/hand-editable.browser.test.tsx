/** Checks hand-editable controls in the other destination. */

import { describeHandEditable } from '../test/hand-editable';
import { otherChecks } from '../test/hand-editable-checks';

describeHandEditable(otherChecks);

import { editorAssistantTools } from '@openstudio/core/assistant/tools';
import { expect, test } from 'vitest';
import { dataChecks, refineChecks, tableChecks } from '../test/hand-editable-checks';

test('the control tables cover exactly the exposed tools', () => {
  const operations = [dataChecks, tableChecks, refineChecks, otherChecks].flatMap(Object.keys);
  expect(operations.sort()).toEqual(
    editorAssistantTools()
      .map(({ operation }) => operation)
      .sort(),
  );
});
