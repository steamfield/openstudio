/** Shows the data boundary and keeps unfinished chart edits separate from other drafts. */
import { useEffect, useRef } from 'react';
import { Button } from '../ui';
import type { useAssistantDraft } from './assistant-draft';
import type { Receipt } from './import-handoff';

/** Binds an edited continuation to the accepted source without replacing ordinary chat. */
export function useRemainingRequest(
  receipt: Receipt | undefined,
  drafts: ReturnType<typeof useAssistantDraft>,
) {
  const request = receipt?.status === 'withdrawn' ? undefined : receipt?.request;
  const { continuation: selected, setContinuation: setEdit } = drafts;
  const ordinary = drafts.ordinary.text;
  const previous = request?.brief.join('\n\n') ?? '';
  const changeData = !!request && selected?.changeData === true;
  const active =
    request && !changeData && (selected || (!ordinary && !receipt?.sent)) ? request : undefined;
  const text = selected?.text ?? previous;
  const differs = !!active && text !== previous;
  return {
    active,
    previous,
    text,
    changeData,
    differs,
    change(next: string) {
      if (request) setEdit({ id: request.source, text: next, changeData });
    },
    select(changeData: boolean) {
      if (request) setEdit({ id: request.source, text: changeData ? text : previous, changeData });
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
      {draft.differs && !draft.text.includes(draft.previous) && (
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
        <Button
          isDisabled={disabled}
          onPress={() => {
            if (draft.differs) draft.select(false);
            onEdit();
          }}
        >
          {draft.active && !draft.differs ? 'Edit' : 'Use saved request'}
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
