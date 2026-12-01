/** Renders the request field and the controls for sending, stopping and sharing rows. */

import { useCallback, useEffect, useRef } from 'react';
import { Button, Field, Switch, TextArea, type TextAreaProps } from '../ui';

/** Inputs and actions for the request region. */
export interface ComposerProps {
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
        const panel = region.current?.closest('section[aria-label="Assistant"]');
        lastFocusInPanel.current = Boolean(panel?.contains(event.target));
      }
    };
    document.addEventListener('focusin', rememberFocus);
    return () => document.removeEventListener('focusin', rememberFocus);
  }, []);
  const wasRunning = useRef(props.running);
  const focusRequest = useCallback(() => region.current?.querySelector('textarea')?.focus(), []);
  useEffect(() => {
    if (wasRunning.current && !props.running) {
      const active = document.activeElement;
      const panel = region.current?.closest('section[aria-label="Assistant"]');
      if (
        (active === document.body && lastFocusInPanel.current) ||
        (active && panel?.contains(active))
      )
        focusRequest();
    }
    wasRunning.current = props.running;
  }, [props.running, focusRequest]);
  const canSend = Boolean(props.value.trim()) && !props.disabled && !props.running;
  const send = () => {
    if (!canSend) return;
    props.onSend();
    focusRequest();
  };
  const keyDown: TextAreaProps['onKeyDown'] = (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };
  return (
    <div ref={region} className="flex flex-col gap-2 border-t border-line-strong p-3">
      {props.selected && (
        <p className="type-body text-ink">
          <span className="type-caption text-muted">Selected </span>
          {props.selected}
        </p>
      )}
      <Field label="Request" layout="stack" help="Enter sends. Shift+Enter starts a new line.">
        <TextArea
          label="Request"
          value={props.value}
          onChange={props.onChange}
          onKeyDown={keyDown}
          rows={3}
          isDisabled={props.disabled}
          placeholder="Ask for a change, or ask about the data"
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <span className="type-caption flex-1 text-muted">
          {props.sendRows ? 'Rows are sent for this chart.' : 'No rows are sent.'}
        </span>
        <Button variant="text" onPress={props.onPreview}>
          See what is sent
        </Button>
        {props.running && <Button onPress={props.onStop}>Stop</Button>}
        <Button isDisabled={!canSend} onPress={send}>
          Send
        </Button>
      </div>
      <Switch
        label="Send rows for this chart"
        value={props.sendRows}
        onChange={props.onRows}
        isDisabled={props.disabled}
      />
    </div>
  );
}
