/** Discloses row sharing and opens the exact request preview from the composer. */
import { useState } from 'react';
import { Button, Popover, Switch } from '../ui';
import { AssistantAction } from './AssistantAction';
import { REVISION_PRIVACY_COPY } from './assistant-copy';

/** Shows the current row-sharing choice without adding controls under the request. */
export function SentPopover({
  sendRows,
  openData,
  rowsBlocked = false,
  disabled,
  suggesting,
  onRows,
  onPreview,
}: {
  sendRows: boolean;
  rowsBlocked?: boolean;
  openData?: boolean;
  disabled: boolean;
  suggesting: boolean;
  onRows(on: boolean): void;
  onPreview(): void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      label="What is sent"
      isOpen={open}
      onOpenChange={setOpen}
      trigger={
        <AssistantAction
          name={`What is sent: ${sendRows && !rowsBlocked ? 'rows' : 'no rows'}`}
          tooltip="What is sent"
          icon="rows"
        />
      }
    >
      <div className="flex flex-col gap-3">
        <Switch
          label="Send rows for this chart"
          value={sendRows && !rowsBlocked}
          onChange={onRows}
          isDisabled={disabled || rowsBlocked}
        />
        <p className="type-caption text-muted">
          {rowsBlocked
            ? "This workspace doesn't send rows to the assistant."
            : sendRows
              ? 'Rows are sent for this chart.'
              : openData
                ? 'No current chart rows are sent.'
                : 'No rows are sent.'}
          {suggesting &&
            !rowsBlocked &&
            ` A suggestion sends the column names and types${sendRows ? ' and rows' : ''}.`}
        </p>
        {openData && <p className="type-caption text-muted">{REVISION_PRIVACY_COPY}</p>}
        <Button
          variant="text"
          onPress={() => {
            setOpen(false);
            onPreview();
          }}
        >
          See exactly what is sent
        </Button>
      </div>
    </Popover>
  );
}
