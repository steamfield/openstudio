/**
 * One data check in the Match section: core's sentence, as written, between the notice's two
 * hairlines, with its fixes as the nearest buttons. A check that stops the map colors its lead
 * sentence `warning` with the warning mark, as a warning notice does.
 */
import type { MapDataIssue } from '@openstudio/core/geography/data-checks';
import type { JSX } from 'react';
import { Button, classes, Icon } from '../../../../../ui';
import type { FixAction } from './issue-fixes';
import { RefusalNote } from './RefusalNote';
import { useRowFocus } from './row-focus';

/** Props for {@link IssueNote}. */
export interface IssueNoteProps {
  /** The data check, whose sentence shows as is. */
  issue: MapDataIssue;
  /** Its fixes as buttons, recommended first; issues with no fix here show none. */
  actions: readonly FixAction[];
  /** Runs a fix. */
  onAction(action: FixAction): void;
  /** The sentence a fix that did not apply left, shown under the buttons. */
  refusal: string | undefined;
}

/**
 * `message` as its lead sentence and the rest: the lead ends at the first full stop that closes a
 * sentence, outside quotation marks, so "“St. Louis”" or "5.4" never split it.
 */
function leadAndRest(message: string): [string, string] {
  let quoted = false;
  for (let position = 0; position < message.length - 1; position += 1) {
    const character = message[position];
    if (character === '“') quoted = true;
    else if (character === '”') quoted = false;
    else if (character === '.' && !quoted && message[position + 1] === ' ')
      return [message.slice(0, position + 1), message.slice(position + 2)];
  }
  return [message, ''];
}

/** A data check's sentence, in one element, with its fix buttons. */
export function IssueNote({ issue, actions, onAction, refusal }: IssueNoteProps): JSX.Element {
  // For a series of repeated places this note replaces the Several rows heading.
  const { headingRef } = useRowFocus();
  const repeated = issue.code === 'several-rows-per-place';
  const [lead, rest] = leadAndRest(issue.message);
  const stops = issue.severity === 'blocks';
  return (
    <div className="flex flex-col gap-2 border-t border-t-line-strong border-b border-b-line py-3 text-ink-2">
      <p
        ref={repeated ? headingRef('Several rows') : undefined}
        tabIndex={repeated ? -1 : undefined}
        className="type-body outline-none focus-visible:focus-ring-inset"
      >
        {stops && (
          <span className="mr-1 inline-flex align-text-bottom text-warning">
            <Icon name="warning" />
          </span>
        )}
        <span className={classes('type-body-strong', stops ? 'text-warning' : 'text-ink')}>
          {lead}
        </span>
        {rest && ` ${rest}`}
      </p>
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actions.map((action) => (
            <Button key={action.label} onPress={() => onAction(action)}>
              {action.label}
            </Button>
          ))}
        </div>
      )}
      <RefusalNote message={refusal} />
    </div>
  );
}
