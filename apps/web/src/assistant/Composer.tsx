/** Renders the request field and the controls for sending, stopping and sharing rows. */

import { PROVIDERS } from '@openstudio/assistant/providers';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Button as AriaButton, TextField as AriaTextField, TextArea } from 'react-aria-components';
import { Field, Icon, Popover, type TextAreaProps, TextField } from '../ui';
import type { Connection } from './assistant-session';
import { ModelPicker } from './ModelPicker';
import { AssistantAction } from './ProviderMenu';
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
  onSuggest?: () => void;
  suggestLabel?: string;
  value: string;
  selected?: string;
  onChange(value: string): void;
  disabled: boolean;
  running: boolean;
  sendRows: boolean;
  onSend(): void;
  onStop(): void;
  onRows(on: boolean): void;
  onPreview(): void;
}

/** Keeps focus in the request after sending or stopping, without taking it from the inspector. */
export function Composer(props: ComposerProps) {
  const region = useRef<HTMLDivElement>(null);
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
  const canSend = Boolean(props.value.trim()) && !props.disabled && !props.running;
  const send = () => {
    if (!canSend) return;
    startedHere.current = true;
    props.onSend();
    focusRequest();
  };
  const keyDown: TextAreaProps['onKeyDown'] = (event) => {
    if (
      event.key !== 'Enter' ||
      event.shiftKey ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    )
      return;
    event.preventDefault();
    send();
  };
  return (
    <section
      aria-label="Assistant request"
      ref={region}
      className="mx-3 mb-3 flex shrink-0 flex-col gap-2 rounded-xs border border-line-control bg-canvas p-1 focus-within:focus-ring"
    >
      {props.selected && (
        <p className="type-body text-ink">
          <span className="type-caption text-muted">Selected </span>
          {props.selected}
        </p>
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
          rows={2}
          placeholder={props.placeholder ?? 'Ask for a change, or ask about the data'}
          className="type-body block min-h-12 w-full resize-y bg-transparent px-1 py-1 text-ink outline-none placeholder:text-muted placeholder:opacity-100 disabled:text-muted"
        />
      </AriaTextField>
      <div className="flex min-w-0 items-center gap-1">
        {props.connected &&
          (props.connected.key.provider === 'custom' ? (
            <CustomModel
              key={props.connected.model}
              model={props.connected.model}
              onChoose={props.onModel}
              disabled={props.disabled || props.running}
            />
          ) : (
            <ModelPicker
              models={props.connected.models}
              value={props.connected.model}
              onChange={props.onModel}
              isDisabled={props.disabled || props.running}
              suggestedOrder={PROVIDERS[props.connected.key.provider].suggestedModels}
              compact
            />
          ))}
        <span className="flex-1" />
        <SentPopover
          sendRows={props.sendRows}
          disabled={props.disabled}
          suggesting={Boolean(props.onSuggest)}
          onRows={props.onRows}
          onPreview={props.onPreview}
        />
        {props.onSuggest && (
          <AssistantAction
            name={props.suggestLabel ?? 'Suggest charts'}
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
        {props.running && <AssistantAction name="Stop" icon="stop" onPress={props.onStop} />}
        <AssistantAction name="Send" icon="send" primary disabled={!canSend} onPress={send} />
      </div>
    </section>
  );
}

/** Commits an endpoint model on blur so typing does not start a conversation per keystroke. */
function CustomModel({
  model,
  onChoose,
  disabled,
}: {
  model: string;
  onChoose(model: string): void;
  disabled: boolean;
}) {
  const [draft, setDraft] = useState(model);
  return (
    <Popover
      label="Model"
      trigger={
        <AriaButton
          aria-label={`Model: ${model}`}
          isDisabled={disabled}
          className="type-caption flex h-control min-w-0 max-w-40 cursor-pointer items-center gap-1 px-1 text-ink-2 data-focus-visible:focus-ring data-disabled:text-muted"
        >
          <span className="truncate">{model}</span>
          <Icon name="caret-down" />
        </AriaButton>
      }
    >
      <Field label="Model" layout="stack" help="Untested. The model must support tool calls.">
        <TextField
          label="Model"
          value={draft}
          onChange={setDraft}
          isDisabled={disabled}
          onBlur={() => {
            if (draft.trim()) onChoose(draft.trim());
            else setDraft(model);
          }}
        />
      </Field>
    </Popover>
  );
}
