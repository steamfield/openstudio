/** Library query controls for the active place. */

import type { LibraryProject } from '@openstudio/library/projects';
import type { ChartMeta } from '@openstudio/library/types';
import type { LibraryQuery } from './query';
export interface ToolbarProps {
  query: LibraryQuery;
  onChange: (query: LibraryQuery) => void;
  charts: readonly ChartMeta[];
  projects: readonly LibraryProject[];
  count: string;
  grid: boolean;
  onGrid: (value: boolean) => void;
}
export function LibraryToolbar(_props: ToolbarProps): import('react').JSX.Element {
  return (
    <>
      <input
        aria-label="Search charts"
        value={_props.query.search ?? ''}
        onChange={(e) => _props.onChange({ ..._props.query, search: e.target.value })}
      />
      <span>{_props.count}</span>
    </>
  );
}
