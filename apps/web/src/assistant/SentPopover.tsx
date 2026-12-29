/** Discloses row sharing and opens the exact request preview from the composer. */
import { useId, useState } from 'react';
import { Button, Popover, Switch } from '../ui';
import { AssistantAction } from './AssistantAction';
import { REVISION_PRIVACY_COPY, ROWS_BLOCKED } from './assistant-copy';
import type { RequestOperation } from './request-disclosure';

/** Shows the current row-sharing choice without adding controls under the request. */
export function SentPopover({
  sendRows,
  sendImages,
  imageRestriction,
  onImages,
  openData,
  rowRestriction,
  disabled,
  suggesting,
  onRows,
  onPreview,
}: {
  sendRows: boolean;
  sendImages?: boolean;
  imageRestriction?: string;
  onImages?(on: boolean): void;
  rowRestriction?: string;
  operation?: RequestOperation;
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
          name={`What is sent: ${sendRows && !rowRestriction ? 'rows' : 'no rows'}${sendImages ? ', images' : ''}`}
          tooltip={sendImages ? 'What is sent · Images on' : 'What is sent'}
          icon="rows"
        />
      }
    >
      <div className="flex flex-col gap-3">
        <Switch
          label="Send rows for this chart"
          value={sendRows && !rowRestriction}
          onChange={onRows}
          isDisabled={disabled || !!rowRestriction}
        />
        <p className="type-caption text-muted">
          {rowRestriction === ROWS_BLOCKED
            ? "This workspace doesn't send rows to the assistant."
            : (rowRestriction ??
              (sendRows
                ? 'Rows are sent for this chart.'
                : openData
                  ? 'No current chart rows are sent.'
                  : 'No rows are sent.'))}
          {suggesting &&
            !rowRestriction &&
            ` A suggestion sends the column names and types${sendRows ? ' and rows' : ''}.`}
        </p>
        {onImages && (
          <ImagePermission
            value={!!sendImages}
            blocked={imageRestriction}
            disabled={disabled}
            onChange={onImages}
          />
        )}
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

/** The same permission in the disclosure and alongside a social review request. */
export function ImagePermission({
  value,
  blocked,
  disabled,
  onChange,
}: {
  value: boolean;
  blocked?: string;
  disabled: boolean;
  onChange(on: boolean): void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <Switch
        label="Share images for this chart"
        value={value}
        isDisabled={disabled || !!blocked}
        onChange={onChange}
        aria-describedby={id}
      />
      <p id={id} className="type-caption text-muted">
        {blocked ??
          'The assistant can request PNG or SVG until you turn this off. Labels and values may be visible even with rows off.'}
      </p>
    </div>
  );
}
