/** Discloses row sharing and opens the exact request preview from the composer. */
import { useState } from 'react';
import { Button, Popover, Switch } from '../ui';
import { AssistantAction } from './AssistantAction';

/** Shows the current row-sharing choice without adding controls under the request. */
export function SentPopover({
  sendRows,
  disabled,
  suggesting,
  onRows,
  onPreview,
}: {
  sendRows: boolean;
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
          name={`What is sent: ${sendRows ? 'rows' : 'no rows'}`}
          tooltip="What is sent"
          icon="rows"
        />
      }
    >
      <div className="flex flex-col gap-3">
        <Switch
          label="Send rows for this chart"
          value={sendRows}
          onChange={onRows}
          isDisabled={disabled}
        />
        <p className="type-caption text-muted">
          {sendRows ? 'Rows are sent for this chart.' : 'No rows are sent.'}
          {suggesting &&
            ` A suggestion sends the column names and types${sendRows ? ' and rows' : ''}.`}
        </p>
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
