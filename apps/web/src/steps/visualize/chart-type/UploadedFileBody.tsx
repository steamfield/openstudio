/**
 * The upload dialog's body once a file is read (`MapUpload` board): the file row with Change file,
 * the sets of a TopoJSON to choose from, the field that names each region with samples and match
 * counts, and the notes on what is left out, what is kept and which names repeat.
 */
import type { UploadedBoundaries } from '@openstudio/geography/uploaded';
import { type JSX, useEffect, useRef, useState } from 'react';
import { FileTrigger } from 'react-aria-components';
import { Button, Notice } from '../../../ui';
import { type ChoiceRow, UploadChoiceList } from './UploadChoiceList';
import {
  fileSummary,
  KEPT_FIELDS,
  leftOutLine,
  matchCount,
  noMatchWarning,
  placesLine,
  SAME_EVERYWHERE,
  samplesLine,
  sharedNames,
} from './upload-copy';
import type { MatchedSet, UploadChoice } from './use-upload-choice';

/** Files the chooser offers. */
export const BOUNDARY_FILE_TYPES = [
  '.geojson',
  '.topojson',
  '.json',
  'application/geo+json',
  'application/json',
];

/** How many fields show before "Show N more fields". */
const SHOWN_FIELDS = 4;

/** Props for {@link UploadedFileBody}. */
export interface UploadedFileBodyProps {
  boundaries: UploadedBoundaries;
  choice: UploadChoice;
  onFile: (file: File) => void;
}

/** The file's name and summary, and Change file. */
function FileRow({ boundaries, onFile }: Omit<UploadedFileBodyProps, 'choice'>): JSX.Element {
  return (
    <div className="flex items-center gap-2">
      <span className="type-data min-w-0 flex-1 truncate text-ink" title={boundaries.fileName}>
        {boundaries.fileName}
      </span>
      <span className="type-caption whitespace-nowrap text-muted">{fileSummary(boundaries)}</span>
      <FileTrigger
        acceptedFileTypes={BOUNDARY_FILE_TYPES}
        onSelect={(files) => {
          const file = files?.item(0);
          if (file) onFile(file);
        }}
      >
        <Button variant="ghost">Change file</Button>
      </FileTrigger>
    </div>
  );
}

/** A set's row: its name, shapes and the names they hold, and its best field's count. */
function setRow(
  { set, key, matches, best }: MatchedSet,
  boundaries: UploadedBoundaries,
): ChoiceRow {
  const names = set.candidates.find(({ property }) => property === best)?.samples ?? [];
  const more = set.shapes - names.length;
  const listed = more > 0 ? `${names.join(', ')} and ${more} more` : names.join(', ');
  const count = matchCount(best === undefined ? undefined : matches.get(best));
  return {
    value: key || boundaries.name,
    detail: `${set.shapes} ${set.shapes === 1 ? 'shape' : 'shapes'}: ${listed}`,
    status: count,
    matches: count !== undefined && count !== 'None match',
  };
}

/** The fields of the chosen set as rows, a field every shape shares disabled with the reason. */
function fieldRows(entry: MatchedSet): ChoiceRow[] {
  return entry.set.candidates.map((candidate) => {
    const count = matchCount(entry.matches.get(candidate.property));
    return {
      value: candidate.property,
      detail: samplesLine(candidate),
      status: candidate.constant ? SAME_EVERYWHERE : count,
      matches: !candidate.constant && count !== undefined && count !== 'None match',
      isDisabled: candidate.constant,
    };
  });
}

/**
 * The read file: what it holds and the choices it offers. When a file has been read, focus moves to
 * its checked choice (the first list's), or to Change file when nothing is checked, since the drop
 * zone that held focus is gone.
 */
export function UploadedFileBody({
  boundaries,
  choice,
  onFile,
}: UploadedFileBodyProps): JSX.Element {
  const [showAll, setShowAll] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const focusedFor = useRef<UploadedBoundaries>(undefined);
  useEffect(() => {
    if (focusedFor.current === boundaries) return;
    focusedFor.current = boundaries;
    const checked = body.current?.querySelector<HTMLElement>('input[type=radio]:checked');
    const target = checked ?? body.current?.querySelector<HTMLElement>('button');
    target?.focus();
  });
  const entry = choice.chosenSet;
  const rows = entry ? fieldRows(entry) : [];
  const chosenAt = rows.findIndex(({ value }) => value === choice.field);
  const shown = showAll || chosenAt >= SHOWN_FIELDS ? rows : rows.slice(0, SHOWN_FIELDS);
  const hidden = rows.length - shown.length;
  const candidate = entry?.set.candidates.find(({ property }) => property === choice.field);
  const shared = sharedNames(candidate);
  const best = entry?.best === undefined ? undefined : entry.matches.get(entry.best);
  const noMatch = noMatchWarning(boundaries.fileName, best);
  const places = noMatch
    ? undefined
    : placesLine(choice.field === undefined ? undefined : entry?.matches.get(choice.field));
  return (
    <div ref={body} className="contents">
      <FileRow boundaries={boundaries} onFile={onFile} />
      {choice.sets.length > 1 && (
        <UploadChoiceList
          label="Boundaries to use"
          rows={choice.sets.map((set) => setRow(set, boundaries))}
          value={entry ? entry.key || boundaries.name : undefined}
          onChange={choice.chooseSet}
        />
      )}
      {entry && entry.set.leftOut > 0 && (
        <p className="type-caption text-muted">{leftOutLine(entry.set.leftOut)}</p>
      )}
      <UploadChoiceList
        label="Region names are in"
        rows={shown}
        value={choice.field}
        onChange={choice.chooseField}
      />
      {hidden > 0 && (
        <Button variant="text" onPress={() => setShowAll(true)}>
          {`Show ${hidden} more ${hidden === 1 ? 'field' : 'fields'}`}
        </Button>
      )}
      {places && <p className="type-caption text-muted">{places}</p>}
      <p className="type-caption text-muted">{KEPT_FIELDS}</p>
      {noMatch && (
        <Notice tone="warning" title={noMatch.title}>
          {noMatch.detail}
        </Notice>
      )}
      {shared && (
        <Notice tone="warning" title={shared.title}>
          {shared.detail}
        </Notice>
      )}
    </div>
  );
}
