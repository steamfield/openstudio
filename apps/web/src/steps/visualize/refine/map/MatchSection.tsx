/** Refine's Match section for a map: the match report and the fixes for places that did not match. */

import { profileColumns } from '@openstudio/core/chart-types/assign';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import { counted } from '@openstudio/core/geography/wording';
import type { OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import { type JSX, type Ref, useLayoutEffect, useMemo } from 'react';
import { useEditor } from '../../../../editor/EditorProvider';
import { Icon, Notice, Section } from '../../../../ui';
import { CombineRows } from './match/CombineRows';
import { IssueNote } from './match/IssueNote';
import { type FixAction, type FixContext, fixAction } from './match/issue-fixes';
import { duplicateValues, type MatchView, matchView } from './match/match-view';
import { ReportLists } from './match/ReportLists';
import { RowFocusContext, useRowFocusProvider } from './match/row-focus';
import { type MapPress, useMapPress } from './match/use-map-press';
import { type MapData, useMapData } from './use-map-data';

/** Props for {@link MatchSection}. */
export interface MatchSectionProps {
  /** The map's project, read through `useMapData`. */
  project: StudioProject;
  /** The operations the map type lists for this section. */
  operations: readonly OperationName[];
}

/** The body text of the partly matched note, from the board. */
const PARTLY_BODY = 'Choose a region for each unmatched place, or leave it off the map.';

/** The heading's meta while the set is on its way or would not load. */
const LOAD_META = { loading: 'Loading', failed: 'Not loaded', unexpected: 'Not loaded' } as const;

/** What the fixes read from `project`'s map, with the loaded set's index. */
function fixContextOf(project: StudioProject, geography: MapData['geography']): FixContext {
  const map = mapOf(project.spec);
  return {
    rows: map?.data ?? [],
    columns: profileColumns(project.spec).columns.map(({ field }) => field),
    match: project.geography?.match,
    index: geography ? featureIndex(geography.geo) : undefined,
  };
}

/**
 * The quiet line in place of the report while the set would not load. The canvas states why,
 * with Try again, so the section repeats neither.
 */
const NOT_LOADED_LINE = 'The match report appears once the boundaries load.';

/**
 * The report's summary line: the partly matched note, or the one line that says all matched. A
 * polite live region (`output`), so a press that changes the count is heard once as the new
 * sentence ("4 of 6 places matched."), and nothing is said on mount. It takes focus (`tabIndex`
 * -1) when a press removes the last row of a group that then goes.
 */
function Summary({ view, focusRef }: { view: MatchView; focusRef: Ref<HTMLOutputElement> }) {
  return (
    <output
      ref={focusRef}
      tabIndex={-1}
      className="block outline-none focus-visible:focus-ring-inset"
    >
      {view.partly ? (
        <Notice title={view.partly.message} isLive={false}>
          <p>{PARTLY_BODY}</p>
        </Notice>
      ) : (
        view.allMatched && (
          <p className="type-body flex items-center gap-1 text-ink-2">
            <Icon name="check" />
            <span>{view.allMatched}</span>
          </p>
        )
      )}
    </output>
  );
}

/** The data check notes, the summary and the report's lists for a map whose set has loaded. */
function MatchReportBody({
  project,
  data,
  mapPress,
}: {
  project: StudioProject;
  data: MapData;
  mapPress: MapPress;
}) {
  const { navigate, state, dispatch } = useEditor();
  const { focus, summaryRef } = useRowFocusProvider();
  const view = matchView(data.report, data.issues);
  const request = state.focusRequest;
  useLayoutEffect(() => {
    if (!request || !['Not matched', 'Matches two regions', 'Several rows'].includes(request.field))
      return;
    focus.showGroup(request.field);
    dispatch({ type: 'focusRequestHandled', key: request.key });
  }, [request, dispatch, focus]);
  const context = useMemo(() => fixContextOf(project, data.geography), [project, data.geography]);
  const run = (control: string, action: FixAction) =>
    action.kind === 'open-data'
      ? navigate({ name: 'data' })
      : void mapPress.press(control, action.call);
  const map = mapOf(project.spec);
  const measure = map?.encoding.color?.field;
  const combine =
    data.coverage && data.geography && data.report?.duplicates.length ? (
      <CombineRows geography={data.geography} measure={measure} />
    ) : null;
  return (
    <RowFocusContext.Provider value={focus}>
      {view.notes.map((issue) => (
        <IssueNote
          key={issue.code}
          issue={issue}
          actions={issue.fixes.flatMap((fix) => fixAction(fix, context) ?? [])}
          onAction={(action) => run(issue.code, action)}
          refusal={mapPress.refusalFor(issue.code)}
        />
      ))}
      {!view.showsDuplicates && combine}
      <Summary view={view} focusRef={summaryRef} />
      {data.coverage && (
        <p className="type-body text-ink-2">
          {counted(data.coverage.sourceRows, 'source row')}.{' '}
          {counted(data.coverage.regionsWithValues, 'region')} with values.
        </p>
      )}
      {view.showsLists && data.report && data.geography && (
        <ReportLists
          report={data.report}
          geography={data.geography}
          combine={view.showsDuplicates ? combine : null}
          duplicateValues={duplicateValues(context.rows, data.report.duplicates, measure)}
          mapPress={mapPress}
        />
      )}
    </RowFocusContext.Provider>
  );
}

/**
 * How many places matched, then the unmatched, ambiguous and duplicate places with their fixes
 * (`map.assignRegion`, `map.ignorePlace`, the summary step), and the places left off the map.
 * While the set loads the heading says so; while it would not load, one quiet line says the report
 * waits for it, and the canvas keeps the reason and Try again.
 */
export function MatchSection({ project }: MatchSectionProps): JSX.Element {
  const data = useMapData(project);
  const mapPress = useMapPress();
  if (data.status !== 'ready')
    return (
      <Section title="Match" meta={LOAD_META[data.status]}>
        {data.status !== 'loading' && <p className="type-caption text-muted">{NOT_LOADED_LINE}</p>}
      </Section>
    );
  return (
    <Section title="Match" meta={matchView(data.report, data.issues).meta || undefined}>
      <MatchReportBody project={project} data={data} mapPress={mapPress} />
    </Section>
  );
}
