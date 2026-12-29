/** Discloses row sharing and opens the exact request preview from the composer. */
import { useEffect, useId, useState } from 'react';
import { Button, Popover, Switch } from '../ui';
import { AssistantAction } from './AssistantAction';
import { REVISION_PRIVACY_COPY, ROWS_BLOCKED } from './assistant-copy';
import { ConfirmRows, PublicDefault, RowStatus } from './RowSharing';
import type { RequestDisclosure } from './request-disclosure';
import type { RowSharing } from './row-permission';

/** Shows the current row-sharing choice without adding controls under the request. */
export function SentPopover({
  rowSharing,
  onRowDefault,
  onConfirmRows,
  disclosure,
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
  disclosure: RequestDisclosure;
  openData?: boolean;
  disabled: boolean;
  suggesting: boolean;
  /** Why rows are or aren't sent. */
  rowSharing: RowSharing;
  onRows(on: boolean): void;
  /** Changes the default for new public-data charts on this device. */
  onRowDefault(on: boolean): void;
  /** Confirms the saved choice for this destination and source. */
  onConfirmRows(): void;
  onPreview(): void;
}) {
  const [open, setOpen] = useState(false);
  const dataRequest = disclosure.operation === 'findData' || disclosure.operation === 'reviseData';
  const editing = disclosure.operation === 'edit';
  const rows = !dataRequest && sendRows && !rowRestriction;
  const once = rows && rowSharing.state === 'off';
  useEffect(() => {
    if (rowSharing.ask && !dataRequest) setOpen(true);
  }, [rowSharing.ask, dataRequest]);
  return (
    <>
      <RowStatus
        sharing={dataRequest ? { ...rowSharing, state: 'off', send: false } : rowSharing}
      />
      <Popover
        label="What is sent"
        isOpen={open}
        onOpenChange={setOpen}
        trigger={
          <AssistantAction
            name={`What is sent: ${rows ? 'rows' : 'no rows'}${editing && sendImages ? ', images' : ''}`}
            tooltip={editing && sendImages ? 'What is sent · Images on' : 'What is sent'}
            icon="rows"
          />
        }
      >
        <div className="flex flex-col gap-3">
          <p className="type-body text-ink">{disclosure.summary}</p>
          {dataRequest ? (
            <p className="type-caption text-muted">
              No current chart rows, chart images or chat history.
            </p>
          ) : (
            <>
              <ConfirmRows
                sharing={rowSharing}
                disabled={disabled || !!rowRestriction}
                confirm={onConfirmRows}
                decline={() => onRows(false)}
              />
              <Switch
                label="Send rows for this chart"
                value={rows && !once}
                onChange={onRows}
                isDisabled={disabled || !!rowRestriction}
              />
              <p className="type-caption text-muted">
                {rowRestriction === ROWS_BLOCKED
                  ? "This workspace doesn't send rows to the assistant."
                  : (rowRestriction ??
                    (once
                      ? 'Sharing rows for this reply only.'
                      : rows
                        ? 'Rows are sent for this chart.'
                        : 'Current chart rows: off.'))}
              </p>
              <p className="type-caption text-muted">
                Chart settings, field names, types, ranges and up to 50 category values per field
                can be sent even with rows off.
                {suggesting && ' Suggest charts uses the same row setting.'} Earlier replies and
                chart text may still contain values.
              </p>
              {editing && onImages && (
                <ImagePermission
                  value={!!sendImages}
                  blocked={imageRestriction}
                  disabled={disabled}
                  onChange={onImages}
                />
              )}
              {editing && openData && (
                <p className="type-caption text-muted">{REVISION_PRIVACY_COPY}</p>
              )}
            </>
          )}
          <PublicDefault
            sharing={rowSharing}
            disabled={disabled || !!rowRestriction}
            change={onRowDefault}
          />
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
    </>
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
