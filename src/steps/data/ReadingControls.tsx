/**
 * The table bar's reading controls: the switch "First row is header" (`data.setHeaderRow`) and
 * the button "Swap rows and columns" (`data.transpose`), both reading `sourceReading` through
 * `useEditor()`. Refusals and the fields-chosen-again notice show in the notice row.
 */

import type { JSX } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Switch } from '../../ui';

/**
 * The header switch, on unless the open project records `headerRow: false`, and the swap button.
 * @throws Never: a refusal shows in the notice row and leaves the switch as it was.
 */
export function ReadingControls(): JSX.Element {
  const { state, apply } = useEditor();
  const headerRow = state.history.present.sourceReading?.headerRow ?? true;
  return (
    <>
      <Switch
        label="First row is header"
        value={headerRow}
        onChange={(on) => apply({ name: 'data.setHeaderRow', input: { on } })}
      />
      <Button variant="ghost" onPress={() => apply({ name: 'data.transpose', input: {} })}>
        Swap rows and columns
      </Button>
    </>
  );
}
