/**
 * The data checks the Symbols section shows, between what places the symbols and how they look:
 * coordinates missing, off the map or swapped, a size column read as text, and, for symbols on
 * regions, the places that matched no region. A table cannot lose a coordinate column the map
 * reads: core refuses the delete, the replacement and a saved file without it. Each is
 * core's sentence with its fix as the nearest button; none takes room while it is not showing.
 */
import type { MapDataIssue } from '@openstudio/core/geography/data-checks';
import { type JSX, useId } from 'react';
import { useEditor } from '../../../../editor/EditorProvider';
import { Button, Notice } from '../../../../ui';

/** Props for {@link SymbolChecks}. */
export interface SymbolChecksProps {
  issues: readonly MapDataIssue[];
}

/** The checks about symbols, in the order core returns them. */
const SYMBOL_CODES: readonly MapDataIssue['code'][] = [
  'value-is-text',
  'no-coordinates',
  'coordinates-missing',
  'coordinates-out-of-range',
  'coordinates-swapped',
  'partly-matched',
];

const PARTLY_BODY =
  'The places left have no symbol. The match report lists them with a fix for each.';

/** `message` split after its first sentence: the notice's title and the rest as its body. */
function splitSentence(message: string): [title: string, body: string | undefined] {
  const end = message.search(/\.\s/);
  if (end < 0) return [message, undefined];
  return [message.slice(0, end + 1), message.slice(end + 2)];
}

/** "Go to Data" for a check whose fix is in the table. */
function GoToData() {
  const { navigate } = useEditor();
  return <Button onPress={() => navigate({ name: 'data' })}>Go to Data</Button>;
}

/** Opens Refine's Match section and brings it into view, as an assistant change reveals one. */
function OpenMatchReport() {
  const { dispatch } = useEditor();
  const key = useId();
  return (
    <Button
      onPress={() =>
        dispatch({
          type: 'changeRevealed',
          reveal: { operation: 'map.ignorePlace', tab: 'refine', key: `${key}-${Date.now()}` },
        })
      }
    >
      Open the match report
    </Button>
  );
}

/** One check: core's sentence and the fix the editor has for it. */
function SymbolCheck({ issue }: { issue: MapDataIssue }) {
  if (issue.code === 'partly-matched')
    return (
      <Notice title={issue.message} actions={<OpenMatchReport />}>
        {PARTLY_BODY}
      </Notice>
    );
  const [title, body] = splitSentence(issue.message);
  const fixable = issue.fixes.some(({ kind }) =>
    ['go-to-data', 'swap-coordinates', 'choose-columns'].includes(kind),
  );
  return (
    <Notice
      tone={issue.severity === 'blocks' ? 'warning' : 'info'}
      title={title}
      actions={fixable ? <GoToData /> : undefined}
    >
      {body}
    </Notice>
  );
}

/** Every check about the symbols, or nothing. */
export function SymbolChecks({ issues }: SymbolChecksProps): JSX.Element | null {
  const shown = issues.filter(({ code }) => SYMBOL_CODES.includes(code));
  if (shown.length === 0) return null;
  return (
    <div className="grid">
      {shown.map((issue) => (
        <SymbolCheck key={issue.code} issue={issue} />
      ))}
    </div>
  );
}
