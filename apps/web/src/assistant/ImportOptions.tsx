/** Presents local import options and scopes removal approval to the option on screen. */
import { isPendingData } from '@openstudio/core/pending-data';
import { useRef, useState } from 'react';
import { useEditor } from '../editor/EditorProvider';
import { rowCount } from '../editor/state/import-divider';
import type { FindDataRequest } from '../opendata/request';
import { svgDataUrl } from '../shared/svg-data-url';
import { Button, Checkbox, TextArea } from '../ui';
import type { AssistantSession } from './assistant-session';
import type { DataReview, ReviewedOption } from './data-review';
import { reviewCopy } from './data-review-copy';
import { boundedBrief, reviewBrief } from './import-handoff';
import { ScopeReview } from './ScopeReview';

const actions = {
  direct: 'Use this data',
  line: 'Use data and change chart',
  table: 'Use data as table',
};
const previews = { direct: 'Import preview', line: 'Line chart preview', table: 'Table preview' };

function Consequences({ option }: { option: ReviewedOption }) {
  return (
    <>
      {option.keeps.length > 0 && (
        <div>
          <h5 className="type-label-strong">Keeps</h5>
          {option.keeps.map((text, i) => (
            <p key={`${i}:${text}`}>{text}</p>
          ))}
        </div>
      )}
      {option.changes.length > 0 && (
        <div>
          <h5 className="type-label-strong">Changes</h5>
          {option.changes.map((text, i) => (
            <p key={`${i}:${text}`}>{text}</p>
          ))}
        </div>
      )}
      {option.notices.map((text, i) => (
        <p className="type-caption text-ink-2" key={`${i}:${text}`}>
          {text}
        </p>
      ))}
    </>
  );
}

function RemainingRequest({
  brief,
  previous,
  busy,
  session,
}: {
  brief: string[];
  previous?: string[];
  busy: boolean;
  session: AssistantSession;
}) {
  const [shorter, setShorter] = useState<string>();
  const complete = brief.join('\n\n');
  const text = shorter ?? complete;
  const confirmed = [...(previous ?? []), ...brief];
  return (
    <>
      <h4 className="type-body-strong">Still to do</h4>
      <p>Review your request after import. Chart changes come next, when you press Send.</p>
      {boundedBrief(brief) ? (
        <p className="whitespace-pre-wrap">{complete}</p>
      ) : (
        <>
          <p>Keep up to 20 messages and 20,000 characters. Edit the text to keep as one message.</p>
          <TextArea label="Request to keep" value={text} onChange={setShorter} isDisabled={busy} />
          <Button
            isDisabled={busy || !boundedBrief([text])}
            onPress={() => session.confirmBrief([text])}
          >
            Keep this wording
          </Button>
        </>
      )}
      {!!previous?.length && (
        <>
          <h5 className="type-label-strong">Previous request</h5>
          <p className="whitespace-pre-wrap">{previous.join('\n\n')}</p>
          <Button
            isDisabled={busy || !boundedBrief(confirmed)}
            onPress={() => session.confirmBrief(confirmed)}
          >
            Include previous request
          </Button>
        </>
      )}
    </>
  );
}

/** Shows only actions backed by the reviewed operation calls. */
export function ImportOptions({
  review,
  request,
  previous,
  rows,
  session,
  busy,
  primary,
  draft,
  onEdit,
}: {
  review: DataReview;
  request: FindDataRequest;
  previous?: string[];
  rows: number;
  session: AssistantSession;
  busy: boolean;
  primary: boolean;
  draft?: string;
  onEdit(text?: string): void;
}) {
  const editor = useEditor();
  const brief = reviewBrief(request);
  const heading = useRef<HTMLHeadingElement>(null);
  const [selected, setSelected] = useState<ReviewedOption>();
  const [approval, setApproval] = useState<ReviewedOption>();
  // A new chart has no rows, period or edits for the import to change.
  const first = isPendingData(editor.state.history.present);
  const blocked = review.status === 'readOnly' || review.status === 'stale';
  const changed = Boolean(draft?.trim());
  const choice =
    selected && review.options.includes(selected)
      ? selected
      : review.options.find((option) => option.route === 'direct');
  function choose(option?: ReviewedOption) {
    setApproval(undefined);
    setSelected(option);
  }
  async function accept(option: ReviewedOption) {
    if (!(await session.useProposal(option, approval === option))) {
      choose();
      heading.current?.focus();
    }
  }
  const alternatives = review.options
    .filter((option) => option.route !== 'direct')
    .map((option, index) => (
      <Button
        key={option.route}
        variant={primary && !choice && index === 0 ? 'primary' : 'secondary'}
        isDisabled={busy}
        onPress={() => choose(option)}
      >
        {option.route === 'line' ? 'Review as line chart' : 'Review as table'}
      </Button>
    ));
  return (
    <div className="type-body flex flex-col items-start gap-2 border-t border-line pt-3 wrap-anywhere">
      <h4 tabIndex={-1} ref={heading} className="type-body-strong focus-visible:focus-ring">
        Chart fit
      </h4>
      <p aria-live="polite">
        {review.reason ?? (first ? 'Ready to use.' : 'Fits the current chart.')}
      </p>
      {(blocked || !choice) && (
        <>
          <h4 className="type-body-strong">Your request</h4>
          <p className="whitespace-pre-wrap">{brief.join('\n\n')}</p>
        </>
      )}
      {!first && (
        <>
          <h4 className="type-body-strong">Rows</h4>
          <p>
            {rowCount(editor.state.history.present)} to {rows.toLocaleString('en-US')}{' '}
            {rows === 1 ? 'row' : 'rows'}.
          </p>
        </>
      )}
      {choice?.periods?.before && <p>Current period: {choice.periods.before}.</p>}
      {choice?.periods?.after && <p>New period: {choice.periods.after}.</p>}
      <ScopeReview review={review} onEdit={onEdit} />
      {changed && (
        <>
          <p>{reviewCopy.draft}</p>
          <Button onPress={() => session.editReview('')}>Use reviewed request</Button>
        </>
      )}
      {review.recheck && (
        <Button isDisabled={busy} onPress={() => void session.checkReview()}>
          Check again
        </Button>
      )}
      {!blocked && choice && (
        <>
          {!first && (
            <>
              <h4 className="type-body-strong">Chart edits</h4>
              <Consequences option={choice} />
            </>
          )}
          {!!choice.periods?.warnings.length && (
            <>
              <h4 className="type-body-strong text-warning">Check these labels</h4>
              {choice.periods.warnings.map((warning, index) => (
                <p key={`${index}:${warning}`}>{warning}</p>
              ))}
            </>
          )}
          <RemainingRequest
            key={JSON.stringify(brief)}
            brief={brief}
            previous={previous}
            busy={busy}
            session={session}
          />
          {choice.removes && (
            <Checkbox
              label="Approve removals"
              value={approval === choice}
              onChange={(value) => setApproval(value ? choice : undefined)}
              isDisabled={busy || changed}
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={primary ? 'primary' : 'secondary'}
              isDisabled={
                busy || changed || !boundedBrief(brief) || (choice.removes && approval !== choice)
              }
              onPress={() => void accept(choice)}
            >
              {actions[choice.route]}
            </Button>
            {choice.route === 'direct' ? (
              alternatives
            ) : (
              <Button onPress={() => choose()}>Cancel</Button>
            )}
          </div>
          {choice.preview && (
            <img
              alt={previews[choice.route]}
              src={svgDataUrl(choice.preview)}
              className="block w-full object-contain"
            />
          )}
        </>
      )}
      {!blocked && !choice && alternatives}
      {(blocked || review.options.length === 0) && <Button isDisabled>Use this data</Button>}
      {review.status === 'refused' && (
        <Button
          variant={primary && !review.options.length ? 'primary' : 'secondary'}
          isDisabled={busy}
          onPress={() => onEdit()}
        >
          Edit request
        </Button>
      )}
      <Button variant="text" onPress={session.hideReview}>
        Return to current chart
      </Button>
    </div>
  );
}
