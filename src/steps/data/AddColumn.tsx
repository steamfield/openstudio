/**
 * The table bar's "Add column" button, which adds an empty "Column N" at the end of the source
 * through `data.addColumn`.
 */

import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Button } from '../../ui';

/**
 * The "Add column" button, reading the editor through `useEditor()`.
 * @throws Never: a refusal shows in the notice row.
 */
export function AddColumn(): JSX.Element {
  const { apply } = useEditor();
  return (
    <Button variant="ghost" onPress={() => apply({ name: 'data.addColumn', input: {} })}>
      Add column
    </Button>
  );
}
