/** Shows the effect of an unapplied edit beside its decision. */
import { Button } from '../ui';
import type { ProposedEdit } from './proposed-edit';

/** Lets the author accept just this call or leave the chart as it is. */
export function ColorReview({
  edit,
  resolve,
}: {
  edit: ProposedEdit;
  resolve?: (apply: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-2">
      <p className="type-body-strong wrap-anywhere">{edit.label}</p>
      <p className="type-body">{edit.stale ?? edit.effect}</p>
      {resolve && (
        <div className="flex gap-2">
          {!edit.stale && <Button onPress={() => resolve(true)}>Apply</Button>}
          <Button onPress={() => resolve(false)}>Cancel</Button>
        </div>
      )}
    </div>
  );
}
