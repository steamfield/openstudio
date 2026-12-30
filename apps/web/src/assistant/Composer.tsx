/** Renders the request field and the controls for sending, stopping and sharing rows. */

import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { TextField as AriaTextField, ButtonContext, TextArea } from 'react-aria-components';
import { Button, Dialog, type TextAreaProps } from '../ui';
import { AssistantAction } from './AssistantAction';
import type { Connection } from './assistant-session';
import { ConnectionModelPicker } from './ConnectionModelPicker';
import type { RequestDisclosure } from './request-disclosure';
import type { RowSharing } from './row-permission';
import { SentPopover } from './SentPopover';

/** Inputs and actions for the request region. */
export interface ComposerProps {
  panelRef: RefObject<HTMLElement | null>;
  connected?: Extract<Connection, { state: 'connected' }>;
  onModel(model: string): void;
  /** False when the run that just ended was not this composer's reply, so focus stays put. */
  refocusAfterRun?: boolean;
  /** Focuses a contextual request once it is visible and editable. */
  requestKey?: string;
  placeholder?: string;
  blocked?: string;
  context?: string;
  onSuggest?: () => void;
  suggestLabel?: string;
  value: string;
  selected?: string;
  /** Drops the selected target from this request. */
  onRemoveSelected?(): void;
  onChange(value: string): void;
  onDiscard(): void;
  disabled: boolean;
  running: boolean;
  sendRows: boolean;
  sendImages?: boolean;
  imageRestriction?: string;
  onImages?(on: boolean): void;
  rowRestriction?: string;
  /** What Send would do now. */
  disclosure: RequestDisclosure;
  openData?: boolean;
  onSend(): void;
  onStop(): void;
  rowSharing: RowSharing;
  onRows(on: boolean): void;
  onRowDefault(on: boolean): void;
  onConfirmRows(): void;
  onPreview(): void;
}

/** Keeps focus in the request after sending or stopping, without taking it from the inspector. */
export function Composer(props: ComposerProps) {
  const region = useRef<HTMLDivElement>(null);
  const selectedId = useId();
  const contextId = useId();
  const blockedId = useId();
  const emptyId = useId();
  const description =
    [
      props.selected ? selectedId : undefined,
      props.context ? contextId : undefined,
      props.blocked ? blockedId : undefined,
    ]
      .filter(Boolean)
      .join(' ') || undefined;
  const lastFocusInPanel = useRef(false);
  useEffect(() => {
    const rememberFocus = (event: FocusEvent) => {
      if (event.target instanceof Element) {
        const panel = props.panelRef.current;
        lastFocusInPanel.current = Boolean(panel?.contains(event.target));
      }
    };
    document.addEventListener('focusin', rememberFocus);
    return () => document.removeEventListener('focusin', rememberFocus);
  }, [props.panelRef]);
  const wasRunning = useRef(props.running);
  const startedHere = useRef(false);
  const focusRequest = useCallback(() => region.current?.querySelector('textarea')?.focus(), []);
  const focusedRequestKey = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!props.requestKey || props.disabled || props.requestKey === focusedRequestKey.current)
      return;
    focusedRequestKey.current = props.requestKey;
    focusRequest();
  }, [props.requestKey, props.disabled, focusRequest]);
  useEffect(() => {
    if (wasRunning.current && !props.running) {
      const shouldFocus = props.refocusAfterRun !== false || startedHere.current;
      startedHere.current = false;
      const active = document.activeElement;
      const panel = props.panelRef.current;
      if (
        shouldFocus &&
        ((active === document.body && lastFocusInPanel.current) ||
          (active && panel?.contains(active)))
      )
        focusRequest();
    }
    wasRunning.current = props.running;
  }, [props.running, props.refocusAfterRun, props.panelRef, focusRequest]);
  const canSend =
    Boolean(props.value.trim()) && !props.disabled && !props.running && !props.blocked;
  const send = () => {
    if (!canSend) return;
    startedHere.current = true;
    props.onSend();
    focusRequest();
  };
  const keyDown: TextAreaProps['onKeyDown'] = (event) => {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (event.key === 'Escape' && props.running) {
      event.preventDefault();
      event.stopPropagation();
      props.onStop();
      return;
    }
    if (event.key !== 'Enter' || event.shiftKey) return;
    event.preventDefault();
    send();
  };
  return (
    <section
      aria-label="Assistant request"
      ref={region}
      className="mx-3 mb-3 flex shrink-0 flex-col gap-2 rounded-xs border border-line-control bg-canvas p-1 focus-within:focus-ring"
    >
      {props.context && (
        <p id={contextId} className="type-caption px-1 pt-1 text-muted">
          {props.context}
        </p>
      )}
      {props.blocked && (
        <span id={blockedId} className="sr-only">
          {props.blocked}
        </span>
      )}
      {props.selected && (
        <div className="flex min-w-0 items-center gap-1 px-1">
          <p
            id={selectedId}
            className="type-body min-w-0 flex-1 truncate text-ink"
            title={props.selected}
          >
            Selected: {props.selected}
          </p>
          {props.onRemoveSelected && (
            <Button
              variant="text"
              aria-label={`Remove ${props.selected} from request`}
              onPress={() => {
                props.onRemoveSelected?.();
                focusRequest();
              }}
            >
              Remove
            </Button>
          )}
        </div>
      )}
      <AriaTextField
        aria-label="Request"
        value={props.value}
        onChange={props.onChange}
        onKeyDown={keyDown}
        isDisabled={props.disabled}
        className="relative w-full min-w-0"
      >
        <TextArea
          aria-describedby={description}
          rows={2}
          placeholder={props.placeholder ?? 'Ask for a change, or ask about the data'}
          className="type-body block min-h-12 max-h-[min(30vh,14rem)] w-full resize-y field-sizing-content bg-transparent py-1 pr-8 pl-1 text-ink outline-none placeholder:text-muted placeholder:opacity-100 disabled:text-muted"
        />
        {props.value && !props.disabled && (
          <span className="absolute top-0 right-0">
            <AssistantAction
              name="Discard draft"
              icon="discard"
              onPress={() => {
                props.onDiscard();
                focusRequest();
              }}
            />
          </span>
        )}
      </AriaTextField>
      <div className="flex min-w-0 items-center gap-1">
        {props.connected && (
          <ConnectionModelPicker
            connected={props.connected}
            onChoose={props.onModel}
            disabled={props.disabled || props.running}
            compact
          />
        )}
        <span className="flex-1" />
        {props.running && (
          <AssistantAction
            name="Stop"
            tooltip="Stop (Esc in request)"
            icon="stop"
            onPress={props.onStop}
          />
        )}
        <SentPopover
          disclosure={props.disclosure}
          openData={props.openData}
          sendRows={props.sendRows}
          rowRestriction={props.rowRestriction}
          disabled={props.disabled}
          suggesting={Boolean(props.onSuggest)}
          rowSharing={props.rowSharing}
          onRows={props.onRows}
          onRowDefault={props.onRowDefault}
          onConfirmRows={props.onConfirmRows}
          sendImages={props.sendImages}
          imageRestriction={props.imageRestriction}
          onImages={props.onImages}
          onPreview={props.onPreview}
        />
        {props.onSuggest && !props.value.trim() && (
          <span className="sr-only" id={emptyId}>
            Enter a request to suggest charts.
          </span>
        )}
        {props.onSuggest && (
          <ComposerAction
            descriptionId={props.blocked ? blockedId : !props.value.trim() ? emptyId : undefined}
            name={props.suggestLabel ?? 'Suggest from this request'}
            tooltip={props.blocked ?? props.suggestLabel ?? 'Suggest from this request'}
            icon="suggest"
            disabled={!canSend}
            onPress={() => {
              if (!canSend) return;
              props.onSuggest?.();
              focusRequest();
            }}
          />
        )}
        <ComposerAction
          descriptionId={props.blocked ? blockedId : undefined}
          name="Send"
          tooltip={props.blocked ?? 'Send'}
          icon="send"
          primary
          disabled={!canSend}
          onPress={send}
        />
      </div>
    </section>
  );
}

/** Connects a composer action to its accessible explanation. */
function ComposerAction({
  descriptionId,
  ...props
}: ComponentProps<typeof AssistantAction> & { descriptionId?: string }) {
  return (
    <ButtonContext.Provider value={{ 'aria-describedby': descriptionId }}>
      <AssistantAction {...props} />
    </ButtonContext.Provider>
  );
}

/** Restores the last brief only on request, checking before replacing a newer draft. */
export function RequestRecovery({
  brief,
  failed,
  current,
  onEdit,
  onEditFailed,
  onClear,
  disabled,
  focusAfterStop,
  children,
}: {
  brief?: string;
  failed?: string;
  current: string;
  onEdit(text: string): void;
  onEditFailed(): void;
  onClear?(): void;
  disabled: boolean;
  focusAfterStop: boolean;
  children?: ReactNode;
}) {
  type Source = 'brief' | 'failed';
  const [replace, setReplace] = useState<Source>();
  const edit = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusAfterStop && !disabled) edit.current?.focus();
  }, [focusAfterStop, disabled]);
  function restore(source: Source, confirmed = false) {
    const text = source === 'brief' ? brief : failed;
    if (!text) return;
    if (!confirmed && current && current !== text) setReplace(source);
    else if (source === 'failed') onEditFailed();
    else onEdit(text);
  }
  if (!brief && !failed) return null;
  return (
    <section
      aria-label={brief ? 'Suggestion request' : 'Unfinished request'}
      className="type-body mx-3 flex max-h-32 shrink-0 flex-col gap-1 overflow-auto border-t border-line py-2"
    >
      {brief && (
        <>
          <h3 className="type-label-strong">Suggestions for</h3>
          <p className="whitespace-pre-wrap wrap-anywhere">{brief}</p>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          ref={edit}
          variant="text"
          isDisabled={disabled}
          onPress={() => restore(brief && brief !== failed ? 'brief' : 'failed')}
        >
          Edit request
        </Button>
        {brief && failed && failed !== brief && (
          <Button variant="text" isDisabled={disabled} onPress={() => restore('failed')}>
            Edit unfinished request
          </Button>
        )}
        {children}
        {brief && onClear && (
          <Button variant="text" isDisabled={disabled} onPress={onClear}>
            Clear brief
          </Button>
        )}
      </div>
      {replace && (
        <Dialog
          title="Replace your draft?"
          isOpen
          onOpenChange={() => setReplace(undefined)}
          actions={
            <>
              <Button onPress={() => setReplace(undefined)}>Cancel</Button>
              <Button
                onPress={() => {
                  restore(replace, true);
                  setReplace(undefined);
                }}
              >
                Replace draft
              </Button>
            </>
          }
        >
          Your unsent text will be replaced with this request.
        </Dialog>
      )}
    </section>
  );
}
