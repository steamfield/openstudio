/** A next action for each empty place or filtered view. */

import { ChartThumbnail } from '../shared/ChartThumbnail';
import { Button } from '../ui';
import type { LibraryQuery } from './query';

function Frames() {
  return (
    <div aria-hidden="true" className="mb-2 flex gap-2 text-muted">
      <div className="h-11 w-17 border border-line p-1">
        <ChartThumbnail kind="line" />
      </div>
      <div className="h-11 w-17 border border-line p-1">
        <ChartThumbnail kind="column" />
      </div>
      <div className="h-11 w-17 border border-dashed border-line-control" />
    </div>
  );
}

/** Preserves search text when expanding a project query to the whole workspace. */
export function LibraryEmpty({
  query,
  title,
  filtered,
  clear,
  everywhere,
  moveHere,
  archived,
}: {
  query: LibraryQuery;
  title: string;
  filtered: boolean;
  clear: () => void;
  everywhere: () => void;
  moveHere: () => void;
  archived?: boolean;
}) {
  const { place } = query;
  const project = typeof place === 'object';
  const search = query.search?.trim();
  let heading = 'No charts yet';
  let hint: string | undefined;
  let actions: import('react').ReactNode;
  if (filtered) {
    heading = search
      ? `No charts match “${search}” in ${title}.`
      : `No charts match these filters in ${title}.`;
    actions = (
      <>
        <Button onPress={clear}>Clear filters</Button>
        {project && (
          <Button variant="ghost" onPress={everywhere}>
            Search everywhere
          </Button>
        )}
      </>
    );
  } else if (project) {
    heading = `No charts in ${title} yet`;
    hint = archived
      ? 'Unarchive this project to add charts.'
      : 'New chart starts a chart here. You can also move charts from your library.';
    actions = !archived && <Button onPress={moveHere}>Move charts here</Button>;
  } else if (place === 'trash') {
    heading = 'Nothing deleted in the last 30 days.';
    hint = 'Charts you delete stay here for 30 days before they are removed for good.';
    actions = <Button href="#/">All charts</Button>;
  } else if (place === 'examples') {
    heading = 'No examples yet';
    hint = 'Open a sample to explore how it was made. Your copy will be here.';
    actions = <Button href="#/new">Browse examples</Button>;
  } else if (place === 'mine') {
    heading = 'You haven’t made a chart yet.';
    actions = <Button href="#/new">Start a chart</Button>;
  } else {
    heading = 'Your charts are in archived projects.';
    actions = <Button onPress={everywhere}>Include archived</Button>;
  }
  return (
    <div className="mx-auto grid max-w-120 justify-items-center gap-3 px-4 py-20 text-center wrap-anywhere">
      {project && !filtered && <Frames />}
      <h2 className="type-headline-small text-ink">{heading}</h2>
      {hint && <p className="type-body text-ink-2">{hint}</p>}
      <div className="flex flex-wrap justify-center gap-2">{actions}</div>
    </div>
  );
}
