/** The notice after a successful Move to my account: where the copy is and what came with it. */
import { Button, Notice } from '../../ui';
import { libraryChartHash } from '../library-list';
import type { MovedChart } from './move-chart';

function themeSentence({ theme }: MovedChart): string {
  if (theme.kind === 'copied')
    return `Its theme “${theme.name}” and uploaded fonts were added to your account.`;
  if (theme.kind === 'present') return `It uses “${theme.name}”, which your account already has.`;
  if (theme.kind === 'missing')
    return `Its theme “${theme.name}” is no longer in this browser, so the chart was copied without it.`;
  return '';
}

/** Says the chart is now in the member's library and links to it. */
export function MovedNotice({ moved }: { moved: MovedChart }) {
  const title = moved.copy.title || 'Untitled chart';
  return (
    <Notice
      title={`Moved “${title}” to your account`}
      actions={<Button href={libraryChartHash(moved.copy)}>Open the copy</Button>}
    >
      {`${themeSentence(moved)} The chart in this browser stays where it is.`.trim()}
    </Notice>
  );
}
