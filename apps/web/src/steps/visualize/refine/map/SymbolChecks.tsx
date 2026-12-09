/**
 * The data checks the Symbols section shows, between what places the symbols and how they look:
 * coordinates missing, off the map or swapped, a size column read as text, and, for symbols on
 * regions, the places that matched no region. A table cannot lose a coordinate column the map
 * reads: core refuses the delete, the replacement and a saved file without it. Each is
 * core's sentence with its fix as the nearest button: swapped coordinates swap in one step, and a
 * check whose fix is choosing other columns points at the Latitude and Longitude selects above it.
 * None takes room while it is not showing.
 */
import type { MapDataIssue } from '@openstudio/core/geography/data-checks';
import { type JSX, useId } from 'react';
import { useEditor } from '../../../../editor/EditorProvider';
import { Button, Notice } from '../../../../ui';
import type { MapPress } from './match/use-map-press';
import type { SymbolReading } from './symbol-reading';

/** Props for {@link SymbolChecks}. */
export interface SymbolChecksProps {
  issues: readonly MapDataIssue[];
  reading: SymbolReading;
  mapPress: MapPress;
}

/** The control name the swap press is kept under, for its refusal. */
const SWAP_CONTROL = 'swap';

/** The checks about symbols, in the order core returns them. */
const SYMBOL_CODES: readonly MapDataIssue['code'][] = [
  'value-is-text',
  'no-coordinates',
  'coordinates-text',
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

/** "Swap latitude and longitude": one `map.setSymbols` step that swaps the two columns. */
function SwapCoordinates({ reading, mapPress }: Omit<SymbolChecksProps, 'issues'>) {
  const { latitude, longitude } = reading;
  if (latitude === undefined || longitude === undefined) return null;
  return (
    <Button
      onPress={() =>
        void mapPress.press(SWAP_CONTROL, {
          name: 'map.setSymbols',
          input: { latitude: longitude, longitude: latitude },
        })
      }
    >
      Swap latitude and longitude
    </Button>
  );
}

/** The fix button a check gets, in the order core recommends them; undefined for none. */
function fixFor(issue: MapDataIssue, props: Omit<SymbolChecksProps, 'issues'>) {
  const kinds = issue.fixes.map(({ kind }) => kind);
  if (kinds.includes('swap-coordinates')) return <SwapCoordinates {...props} />;
  if (kinds.includes('go-to-data')) return <GoToData />;
  return undefined;
}

/** One check: core's sentence and the fix the editor has for it. */
function SymbolCheck({
  issue,
  ...props
}: { issue: MapDataIssue } & Omit<SymbolChecksProps, 'issues'>) {
  if (issue.code === 'partly-matched')
    return (
      <Notice title={issue.message} actions={<OpenMatchReport />}>
        {PARTLY_BODY}
      </Notice>
    );
  const [title, body] = splitSentence(issue.message);
  const swapRefusal = props.mapPress.refusalFor(SWAP_CONTROL);
  return (
    <Notice
      tone={issue.severity === 'blocks' ? 'warning' : 'info'}
      title={title}
      actions={fixFor(issue, props)}
    >
      {body}
      {issue.code === 'coordinates-swapped' && swapRefusal && (
        <span className="type-caption block text-danger">{swapRefusal}</span>
      )}
    </Notice>
  );
}

/** Every check about the symbols, or nothing. */
export function SymbolChecks({ issues, ...props }: SymbolChecksProps): JSX.Element | null {
  const shown = issues.filter(({ code }) => SYMBOL_CODES.includes(code));
  if (shown.length === 0) return null;
  return (
    <div className="grid">
      {shown.map((issue) => (
        <SymbolCheck key={issue.code} issue={issue} {...props} />
      ))}
    </div>
  );
}
