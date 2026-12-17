/** The notice that links to the charts the author just duplicated or imported. */

import type { ChartMeta } from '@openstudio/library/types';
import { chartHash, DEFAULT_ROUTE } from '../app/routes';
import type { RecentLibraryAddition } from '../charts/library-actions';
import { Button, Notice } from '../ui';
import { distinctTitle, SHORT_ID_LENGTH } from './title-collisions';

/** The recent addition, the charts it can still link to, and the filter it controls. */
export interface RecentAdditionNoticeProps {
  addition: RecentLibraryAddition;
  /** The library's charts as they are now, so later title edits show in the links. */
  charts: readonly ChartMeta[];
  /** Short ids of charts whose title another chart shares. */
  shortIds: ReadonlyMap<string, string>;
  isFiltered: boolean;
  onFilterChange(isFiltered: boolean): void;
  onDismiss(): void;
}

/**
 * Lists the charts still in the library from the latest duplicate or import, each linked by its
 * current title and id, with a filter for an import's charts.
 */
export function RecentAdditionNotice({
  addition,
  charts,
  shortIds,
  isFiltered,
  onFilterChange,
  onDismiss,
}: RecentAdditionNoticeProps) {
  const isImport = addition.kind === 'imported';
  const count = addition.ids.length;
  const summary = `Just imported ${count} ${count === 1 ? 'chart' : 'charts'}`;
  return (
    <Notice
      title={isImport ? summary : 'Just duplicated'}
      onDismiss={onDismiss}
      actions={
        isImport && (
          <Button onPress={() => onFilterChange(!isFiltered)}>
            {isFiltered ? 'Show all charts' : 'Show only these'}
          </Button>
        )
      }
    >
      <ul
        className="max-h-40 overflow-y-auto p-1"
        aria-label={isImport ? 'Just imported charts' : 'Just duplicated chart'}
      >
        {charts.map(({ id, title }) => (
          <li key={id}>
            <a href={chartHash(id, DEFAULT_ROUTE)} className="text-ink underline">
              {distinctTitle(title, shortIds.get(id) ?? id.slice(0, SHORT_ID_LENGTH))}
            </a>
          </li>
        ))}
      </ul>
    </Notice>
  );
}
