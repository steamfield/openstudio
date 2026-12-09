/** Refine's Match section for a map: the match report and the fixes for places that did not match. */

import { profileColumns } from '@openstudio/core/chart-types/assign';
import { featureIndex } from '@openstudio/core/geography/feature-index';
import type { OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import { type JSX, useMemo } from 'react';
import { boundaryNotice, requestBoundaryRetry } from '../../../../charts/geography';
import { useEditor } from '../../../../editor/EditorProvider';
import { Button, Icon, Notice, Section } from '../../../../ui';
import { IssueNote } from './match/IssueNote';
import { type FixAction, type FixContext, fixAction } from './match/issue-fixes';
import { duplicateValues, type MatchView, matchView } from './match/match-view';
import { COMBINE_CONTROL, ReportLists } from './match/ReportLists';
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
const PARTLY_BODY =
  'The rest are gray on the map. Choose a region for each, or leave it off the map.';

/** The heading's meta while the set is on its way or would not load. */
const LOAD_META = { loading: 'Loading', failed: 'Not loaded', unexpected: 'Not loaded' } as const;

/** What the fixes read from `project`'s map, with the loaded set's index. */
function fixContextOf(project: StudioProject, geography: MapData['geography']): FixContext {
  const map = mapOf(project.spec);
  return {
    rows: map?.data ?? [],
    columns: profileColumns(project.spec).columns.map(({ field }) => field),
    match: project.geography?.match,
    measure: map?.encoding.color?.field,
    index: geography ? featureIndex(geography.geo) : undefined,
  };
}

/** The set's load sentence in place of the report, with Try again when the connection stopped it. */
function LoadNotice({ data, project }: { data: MapData; project: StudioProject }) {
  const source = project.geography?.source;
  if (source?.kind !== 'bundled') return null;
  const retry = data.status === 'failed';
  return (
    <Notice
      tone="warning"
      title={boundaryNotice(source.id)}
      actions={retry && <Button onPress={requestBoundaryRetry}>Try again</Button>}
    />
  );
}

/** The report's summary line: the partly matched note, or the one line that says all matched. */
function Summary({ view }: { view: MatchView }) {
  if (view.partly)
    return (
      <Notice title={view.partly.message}>
        <p>{PARTLY_BODY}</p>
      </Notice>
    );
  if (!view.allMatched) return null;
  return (
    <p className="type-body flex items-center gap-1 text-ink-2">
      <Icon name="check" />
      <span>{view.allMatched}</span>
    </p>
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
  const { navigate } = useEditor();
  const view = matchView(data.report, data.issues);
  const context = useMemo(() => fixContextOf(project, data.geography), [project, data.geography]);
  const run = (control: string, action: FixAction) =>
    action.kind === 'open-data'
      ? navigate({ name: 'data' })
      : void mapPress.press(control, action.call);
  const combine = (['sum', 'mean'] as const).flatMap(
    (summary) => fixAction({ kind: 'combine-rows', summary }, context) ?? [],
  );
  return (
    <>
      {view.notes.map((issue) => (
        <IssueNote
          key={issue.code}
          issue={issue}
          actions={issue.fixes.flatMap((fix) => fixAction(fix, context) ?? [])}
          onAction={(action) => run(issue.code, action)}
          refusal={mapPress.refusalFor(issue.code)}
        />
      ))}
      <Summary view={view} />
      {view.showsLists && data.report && data.geography && (
        <ReportLists
          report={data.report}
          geography={data.geography}
          showsDuplicates={view.showsDuplicates}
          duplicateValues={duplicateValues(context.rows, data.report.duplicates, context.measure)}
          combineActions={combine}
          onAction={(action) => run(COMBINE_CONTROL, action)}
          mapPress={mapPress}
        />
      )}
    </>
  );
}

/**
 * How many places matched, then the unmatched, ambiguous and duplicate places with their fixes
 * (`map.assignRegion`, `map.ignorePlace`, the summary step), and the places left off the map.
 * While the set loads the heading says so; a set that would not load shows its sentence instead.
 */
export function MatchSection({ project }: MatchSectionProps): JSX.Element {
  const data = useMapData(project);
  const mapPress = useMapPress();
  if (data.status !== 'ready')
    return (
      <Section title="Match" meta={LOAD_META[data.status]}>
        {data.status !== 'loading' && <LoadNotice data={data} project={project} />}
      </Section>
    );
  return (
    <Section title="Match" meta={matchView(data.report, data.issues).meta || undefined}>
      <MatchReportBody project={project} data={data} mapPress={mapPress} />
    </Section>
  );
}
