/** Renders the request field and the controls for sending, stopping and sharing rows. */

import { type ComponentProps, type RefObject, useCallback, useEffect, useId, useRef } from 'react';
import { TextField as AriaTextField, ButtonContext, TextArea } from 'react-aria-components';
import { Button, type TextAreaProps } from '../ui';
import { AssistantAction } from './AssistantAction';
import type { Connection } from './assistant-session';
import { ConnectionModelPicker } from './ConnectionModelPicker';
import {
  type RequestDisclosure,
  type RequestOperation,
  requestDisclosure,
} from './request-disclosure';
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
  disabled: boolean;
  running: boolean;
  sendRows: boolean;
  sendImages?: boolean;
  imageRestriction?: string;
  onImages?(on: boolean): void;
  rowRestriction?: string;
  /** What Send would do now. */
  operation?: RequestOperation;
  disclosure?: RequestDisclosure;
  openData?: boolean;
  onSend(): void;
  onStop(): void;
  onRows(on: boolean): void;
  onPreview(): void;
}

/** Keeps focus in the request after sending or stopping, without taking it from the inspector. */
export function Composer(props: ComposerProps) {
  const region = useRef<HTMLDivElement>(null);
  const selectedId = useId();
  const contextId = useId();
  const blockedId = useId();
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
        className="w-full min-w-0"
      >
        <TextArea
          aria-describedby={description}
          rows={2}
          placeholder={props.placeholder ?? 'Ask for a change, or ask about the data'}
          className="type-body block min-h-12 max-h-[min(30vh,14rem)] w-full resize-y field-sizing-content bg-transparent px-1 py-1 text-ink outline-none placeholder:text-muted placeholder:opacity-100 disabled:text-muted"
        />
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
        <SentPopover
          disclosure={
            props.disclosure ??
            requestDisclosure({
              operation: props.operation ?? 'edit',
              view: { connection: props.connected ?? { state: 'none' } },
            })
          }
          openData={props.openData}
          sendRows={props.sendRows}
          rowRestriction={props.rowRestriction}
          disabled={props.disabled}
          suggesting={Boolean(props.onSuggest)}
          onRows={props.onRows}
          sendImages={props.sendImages}
          imageRestriction={props.imageRestriction}
          onImages={props.onImages}
          onPreview={props.onPreview}
        />
        {props.onSuggest && (
          <ComposerAction
            descriptionId={props.blocked ? blockedId : undefined}
            name={props.suggestLabel ?? 'Suggest charts'}
            tooltip={props.blocked ?? props.suggestLabel ?? 'Suggest charts'}
            icon="suggest"
            disabled={!canSend}
            onPress={() => {
              if (!canSend) return;
              startedHere.current = true;
              props.onSuggest?.();
              focusRequest();
            }}
          />
        )}
        {props.running && (
          <AssistantAction
            name="Stop"
            tooltip="Stop (Esc in request)"
            icon="stop"
            onPress={props.onStop}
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
