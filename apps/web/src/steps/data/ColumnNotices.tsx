/**
 * The notices above the Data grid about how columns are read, computed from the current source
 * values on every render (nothing about detection is stored): a mixed-column notice for a text
 * column most of whose values read as one format, and the ambiguous-date picker.
 */

import { fieldType } from '@openstudio/core/document';
import { type StudioProject, sourceIdentityField } from '@openstudio/core/project';
import { dateReadings } from '@openstudio/core/reading/alternatives';
import { cellText, readValue } from '@openstudio/core/reading/cells';
import { readColumn } from '@openstudio/core/reading/detect';
import type { ColumnFormat, DatePattern } from '@openstudio/core/reading/types';
import { Fragment, type JSX, type ReactNode } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Notice } from '../../ui';
import { DateReadingPicker } from './DateReadingPicker';
import { gridColumns } from './grid';

/** A text column most of whose values read as one number or date format, with its first unread row. */
interface MixedNotice {
  kind: 'mixed';
  column: string;
  format: Exclude<ColumnFormat, { type: 'text' }>;
  matched: number;
  total: number;
  emptied: string;
  /** The first row that did not read: its 0-based index, identity value and text as written. */
  unread: { index: number; id: string | undefined; text: string };
}

/** A text column whose dates fit both day orders. */
interface AmbiguousNotice {
  kind: 'ambiguous';
  column: string;
  readings: ReturnType<typeof dateReadings>;
}

type ColumnNotice = MixedNotice | AmbiguousNotice;

/** The notice `column` needs given the text of its values, or null when it reads cleanly. */
function noticeFor(
  project: StudioProject,
  column: string,
  values: readonly string[],
): ColumnNotice | null {
  const reading = readColumn(column, values);
  if (reading.ambiguous) {
    return { kind: 'ambiguous', column, readings: dateReadings(column, values) };
  }
  const { nearMiss, unread } = reading;
  if (!nearMiss || nearMiss.format.type === 'text' || unread.length === 0) return null;
  const index = unread[0];
  const key = sourceIdentityField(project);
  const id = key === undefined ? undefined : String(project.source[index][key]);
  return {
    kind: 'mixed',
    column,
    format: nearMiss.format,
    matched: nearMiss.matched,
    total: reading.total,
    emptied: emptyRows(values, nearMiss.format),
    unread: { index, id, text: values[index].trim() },
  };
}

/**
 * The notices for every text column of the project, in column order. Pure: the same project
 * always gives the same notices, so they follow the current values and nothing is stored.
 * @throws Never.
 */
function columnNotices(project: StudioProject): ColumnNotice[] {
  const { source, sourceFields } = project;
  return gridColumns(source, sourceFields).flatMap((column) => {
    if (fieldType(source, column, sourceFields) !== 'text') return [];
    const values = source.map((row) => cellText(row[column], undefined));
    return noticeFor(project, column, values) ?? [];
  });
}

// The detector's sample stops at 20 and excludes placeholders such as n/a.
function emptyRows(texts: readonly string[], format: ColumnFormat) {
  const rows = texts.flatMap((text, index) =>
    text !== '' && readValue(text, format) == null ? [String(index + 1)] : [],
  );
  if (rows.length === 1) return `row ${rows[0]}`;
  if (rows.length > 3) return `${rows.length} rows`;
  return `rows ${new Intl.ListFormat('en').format(rows)}`;
}

/** The four sentences of a mixed-column notice, each its own text. */
function mixedSentences(notice: MixedNotice): string[] {
  const { column, format, matched, total, unread } = notice;
  const noun = format.type === 'number' ? 'numbers' : 'dates';
  const article = format.type === 'number' ? 'a number' : 'a date';
  return [
    `${column} is read as text.`,
    `${matched} of ${total} values look like ${noun}.`,
    `Row ${unread.index + 1} holds “${unread.text}”.`,
    `A chart cannot use this column for values until it is ${article}.`,
  ];
}

/** The notice for a column that is mostly one format, with a way to jump to the odd row and to leave it empty. */
function MixedColumnNotice({ notice }: { notice: MixedNotice }): JSX.Element {
  const { column, format, unread } = notice;
  const row = unread.index + 1;

  return (
    <Notice
      tone="warning"
      title={`${column} has mixed values`}
      actions={
        <>
          <RevealCellButton
            column={column}
            index={unread.index}
          >{`Go to row ${row}`}</RevealCellButton>
          <ReadColumnAnyway
            column={column}
            format={format}
          >{`Read as ${format.type}, leave ${notice.emptied} empty`}</ReadColumnAnyway>
        </>
      }
    >
      {mixedSentences(notice).map((sentence, i) => (
        <Fragment key={sentence}>
          {i > 0 && ' '}
          {sentence}
        </Fragment>
      ))}
    </Notice>
  );
}

/** The notice for a date column that could be day first or month first. */
function AmbiguousDatesNotice({ notice }: { notice: AmbiguousNotice }): JSX.Element {
  const { apply } = useEditor();
  const { column, readings } = notice;

  function readAs(date: DatePattern) {
    apply({
      name: 'data.setColumnType',
      input: { column, type: 'date', format: { type: 'date', date }, unreadable: 'refuse' },
    });
  }

  return (
    <Notice tone="info" title={`Dates in ${column} could be read two ways`}>
      <DateReadingPicker readings={readings} onPick={readAs} />
    </Notice>
  );
}

/**
 * The column notices, read from the editor through `useEditor()`: a region named "Column notices"
 * holding one notice per column that needs one, or nothing when no column does. "Go to row N"
 * dispatches `dataCellRevealed` with the row's identity value and the column; the reading
 * choices apply `data.setColumnType`.
 * @throws Never.
 */
export function ColumnNotices(): JSX.Element | null {
  const { state } = useEditor();
  const notices = columnNotices(state.history.present);
  if (notices.length === 0) return null;
  return (
    <section aria-label="Column notices" className="flex flex-col gap-2 px-4 pt-4">
      {notices.map((notice) =>
        notice.kind === 'mixed' ? (
          <MixedColumnNotice key={`mixed:${notice.column}`} notice={notice} />
        ) : (
          <AmbiguousDatesNotice key={`ambiguous:${notice.column}`} notice={notice} />
        ),
      )}
    </section>
  );
}

/** Reuses the grid's row reveal request for notices and refused pastes or column readings. */
export function RevealCellButton({
  column,
  index,
  children,
  onReveal,
}: {
  column: string;
  index: number;
  onReveal?: () => void;
  children: ReactNode;
}): JSX.Element | null {
  const { state, dispatch } = useEditor();
  const project = state.history.present;
  const key = sourceIdentityField(project);
  const row = project.source[index];
  if (key === undefined || !row) return null;
  const id = String(row[key]);
  return (
    <Button
      onPress={() => {
        dispatch({ type: 'dataCellRevealed', cell: { row: id, column } });
        onReveal?.();
      }}
    >
      {children}
    </Button>
  );
}

/** The existing explicit opt-in to leave unreadable values empty. */
export function ReadColumnAnyway({
  column,
  format,
  onRead,
  children,
}: {
  column: string;
  format: ColumnFormat;
  onRead?: () => void;
  children: ReactNode;
}): JSX.Element {
  const { apply } = useEditor();
  return (
    <Button
      onPress={
        onRead ??
        (() =>
          apply({
            name: 'data.setColumnType',
            input: { column, type: format.type, format, unreadable: 'empty' },
          }))
      }
    >
      {children}
    </Button>
  );
}

/** A refused column reading, kept beside its header with the same recovery as mixed values. */
export function ColumnReadingRefusal({
  column,
  format,
  texts,
  onRead,
  onDismiss,
}: {
  column: string;
  format: ColumnFormat;
  texts: readonly string[];
  onRead(): void;
  onDismiss(): void;
}): JSX.Element {
  const unread = texts.flatMap((text, index) =>
    readValue(text, format) === undefined ? [{ text, index }] : [],
  );
  const first = unread[0];
  const noun = format.type === 'number' ? 'numbers' : 'dates';
  return (
    <Notice
      tone="warning"
      title={`Some ${column} values aren't ${noun}`}
      onDismiss={onDismiss}
      actions={
        <>
          <ReadColumnAnyway
            column={column}
            format={format}
            onRead={onRead}
          >{`Read as ${format.type}, leave ${emptyRows(texts, format)} empty`}</ReadColumnAnyway>
          {first && (
            <RevealCellButton column={column} index={first.index} onReveal={onDismiss}>
              Show the first one
            </RevealCellButton>
          )}
        </>
      }
    >
      {first && `“${first.text}”${unread.length > 1 ? ' and others' : ''} would become empty.`}
    </Notice>
  );
}
