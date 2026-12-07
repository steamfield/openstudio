/**
 * A walkthrough's steps as an ordered list of buttons. The current step
 * carries `aria-current="step"`; steps before it are done and steps after it
 * upcoming, which walkthrough.css sets in secondary ink and muted. The list is
 * one tab stop: Left and Right move focus between steps, and Enter or Space
 * presses the focused one, which seeks to it. Focus never leaves the list.
 */
import { type KeyboardEvent, useRef, useState } from 'react';

export type StepListProps = {
  captions: readonly string[];
  /** The step the walkthrough is on. */
  current: number;
  onSeek: (index: number) => void;
  /** The list's accessible name. */
  label?: string;
};

/** Where a step stands against the current one. */
export function stepState(index: number, current: number): 'done' | 'current' | 'upcoming' {
  if (index < current) return 'done';
  return index === current ? 'current' : 'upcoming';
}

/** The keyboard-navigable step list. */
export function StepList({ captions, current, onSeek, label = 'Steps' }: StepListProps) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // The roving tab stop: the step the reader last focused, else the current one.
  const [focused, setFocused] = useState<number | null>(null);
  const stop = focused ?? current;

  const moveFocus = (event: KeyboardEvent, index: number) => {
    const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!offset) return;
    event.preventDefault();
    const next = Math.min(captions.length - 1, Math.max(0, index + offset));
    setFocused(next);
    buttons.current[next]?.focus({ preventScroll: true });
  };

  return (
    <ol className="walkthrough-steps" aria-label={label}>
      {captions.map((caption, index) => (
        <li key={caption} data-step={stepState(index, current)}>
          <button
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            className="walkthrough-step"
            aria-current={index === current ? 'step' : undefined}
            tabIndex={index === stop ? 0 : -1}
            onFocus={() => setFocused(index)}
            onBlur={() => setFocused(null)}
            onKeyDown={(event) => moveFocus(event, index)}
            onClick={() => onSeek(index)}
          >
            {caption}
          </button>
        </li>
      ))}
    </ol>
  );
}
