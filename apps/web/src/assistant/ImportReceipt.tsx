/** Shows the data boundary and keeps unfinished chart edits separate from other drafts. */
import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui';
import type { Receipt } from './import-handoff';

/** Edits stay in the panel and belong only to this accepted request. */
export function useRemainingRequest(receipt: Receipt | undefined, ordinary: string) {
  const request = receipt?.status === 'withdrawn' ? undefined : receipt?.request;
  const [edit, setEdit] = useState<{
    request: Receipt['request'];
    text: string;
    changeData?: boolean;
  }>();
  const selected = request && edit?.request === request ? edit : undefined;
  const previous = request?.brief.join('\n\n') ?? '';
  const changeData = selected?.changeData === true;
  const active =
    request && !changeData && (selected || (!ordinary && !receipt?.sent)) ? request : undefined;
  const text = selected?.text ?? previous;
  const differs = !!active && !text.includes(previous);
  return {
    active,
    previous,
    text,
    changeData,
    differs,
    change(next: string) {
      if (request) setEdit({ request, text: next, changeData });
    },
    select(changeData: boolean) {
      if (request) setEdit({ request, text: changeData ? text : previous, changeData });
    },
    release() {
      setEdit(undefined);
    },
  };
}

/** The adjacent composer owns Send and its preview, keyboard shortcut and disclosure. */
export function ImportReceipt({
  receipt,
  draft,
  disabled,
  onClear,
  onChoose,
  onChangeData,
  onEdit,
}: {
  receipt: Receipt;
  draft: ReturnType<typeof useRemainingRequest>;
  disabled: boolean;
  onClear(): void;
  onChoose(): void;
  onChangeData(): void;
  onEdit(): void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (receipt.status === 'accepted' && !receipt.sent) heading.current?.focus();
  }, [receipt.status, receipt.sent]);
  if (receipt.status === 'withdrawn')
    return (
      <p role="status" className="type-body p-3">
        The remaining request was set aside because its data is no longer current.
      </p>
    );
  const { rows, columns } = receipt.request;
  return (
    <section
      aria-label="Next step"
      className="type-body mx-3 mb-2 flex max-h-52 shrink-0 flex-col gap-2 overflow-y-auto border-t border-line pt-2 wrap-anywhere"
    >
      <h3 ref={heading} tabIndex={-1} className="type-body-strong focus-visible:focus-ring">
        Data replaced
      </h3>
      <p className="type-caption text-muted">
        {rows} {rows === 1 ? 'row' : 'rows'} · {columns} {columns === 1 ? 'column' : 'columns'}
      </p>
      {receipt.status === 'accepted' && !receipt.sent && (
        <p role="status" className="sr-only">
          Data replaced. Your remaining request is ready to edit.
        </p>
      )}
      {receipt.status === 'changed' && <p>The chart changed since this request.</p>}
      {receipt.status === 'restored' && <p>This request may include work already done.</p>}
      {draft.differs && (
        <Button
          isDisabled={disabled}
          onPress={() => {
            draft.change(
              `Previous request for reference only:\n${draft.previous}\n\nCurrent task:\n${draft.text}`,
            );
            onEdit();
          }}
        >
          Include previous request for context
        </Button>
      )}
      {(!draft.active || draft.differs) && (
        <p className="type-caption whitespace-pre-wrap text-ink-2">{draft.previous}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button isDisabled={disabled} onPress={onEdit}>
          {draft.active ? 'Edit' : 'Use previous request'}
        </Button>
        <Button variant="text" isDisabled={disabled} onPress={onClear}>
          Clear
        </Button>
        <Button variant="text" isDisabled={disabled} onPress={onChoose}>
          Choose a chart type
        </Button>
        {draft.active && (
          <Button variant="text" isDisabled={disabled} onPress={onChangeData}>
            Change data
          </Button>
        )}
      </div>
    </section>
  );
}
