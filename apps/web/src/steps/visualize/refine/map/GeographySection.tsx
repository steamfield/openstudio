/**
 * Refine's Geography section for a map: which set it draws ("Map of"), its place columns
 * ("Places") and, on uploaded boundaries, which of their fields names each region. Symbols placed
 * by latitude and longitude match no places, so that map shows a line saying so instead.
 */

import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { deriveChartType } from '@openstudio/core/chart-type';
import { profileColumns } from '@openstudio/core/chart-types/assign';
import { BUNDLED_GEOGRAPHY_NAMES, type BundledGeographyId } from '@openstudio/core/geography/types';
import { coordinatesOf } from '@openstudio/core/operations/map-coordinates';
import type { UploadMapType } from '@openstudio/core/operations/map-upload';
import type { OperationCall, OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { GEOGRAPHIES } from '@openstudio/geography/catalog';
import { type JSX, useState } from 'react';
import type { CommandDeps } from '../../../../editor/commands/commands';
import {
  type BoundaryRun,
  runOperationWithBoundaries,
} from '../../../../editor/commands/run-operation';
import { useEditor } from '../../../../editor/EditorProvider';
import { Button, Field, Section, Select, type SelectOption } from '../../../../ui';
import { fromOption, toOption, withNone } from '../../../field-options';
import { GeographyPicker } from '../../chart-type/GeographyPicker';
import { UploadBoundaries } from '../../chart-type/UploadBoundaries';
import { usePickerMemory } from '../../chart-type/use-picker-memory';
import { type MapPress, useMapPress } from './match/use-map-press';
import { RegionNamesField } from './RegionNamesField';

/**
 * Applies a set chosen from Change: `map.setGeography`, with `map.setMatchColumns` in the same undo
 * step when the author picked a place column in the dialog. Choosing the set the map already draws
 * only rematches, and is dropped when the columns are the same too.
 */
function changeSet(
  deps: CommandDeps,
  id: BundledGeographyId,
  columns: string[] | undefined,
  signal: AbortSignal | undefined,
): Promise<BoundaryRun> {
  const present = deps.getState().history.present.geography;
  const rematch: OperationCall[] = columns
    ? [{ name: 'map.setMatchColumns', input: { columns } }]
    : [];
  const current = present?.source.kind === 'bundled' ? present.source.id : undefined;
  if (current !== id)
    return runOperationWithBoundaries(
      deps,
      { name: 'map.setGeography', input: { id } },
      { signal, alsoApply: rematch },
    );
  const [call] = rematch;
  if (!call || present?.match?.columns?.join('\n') === columns?.join('\n'))
    return Promise.resolve({ status: 'dropped' });
  return runOperationWithBoundaries(deps, call, { signal });
}

/** A word joined by a hyphen, such as "us-atlas", which the source line never breaks. */
const HYPHENATED = /(\S+-\S+)/u;

/** "Source: {source}", with each hyphenated word kept on one line. */
function SourceLine({ source }: { source: string }): JSX.Element {
  return (
    <>
      Source:{' '}
      {source.split(HYPHENATED).map((part, i) =>
        HYPHENATED.test(part) ? (
          <span key={`${i}:${part}`} className="whitespace-nowrap">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** Props for {@link GeographySection}. */
export interface GeographySectionProps {
  /** The map's project, for its `geography` reference and match. */
  project: StudioProject;
  /** The operations the map type lists for this section. */
  operations: readonly OperationName[];
}

const COLUMNS_CONTROL = 'columns';

/** The set a project's map names, with what the catalog says about it. */
interface MapSet {
  id: BundledGeographyId | undefined;
  name: string;
  source: string | undefined;
  keyParts: 1 | 2;
}

/** The set `project` draws: a bundled set from the catalog, or uploaded boundaries by their name. */
function mapSetOf(project: StudioProject): MapSet {
  const source = project.geography?.source;
  if (source?.kind !== 'bundled')
    return {
      id: undefined,
      name: source?.name ?? 'Your boundaries',
      source: undefined,
      keyParts: 1,
    };
  const entry = GEOGRAPHIES.find(({ id }) => id === source.id);
  return {
    id: source.id,
    name: BUNDLED_GEOGRAPHY_NAMES[source.id],
    source: entry?.source,
    keyParts: entry?.keyParts ?? 1,
  };
}

/** The columns an author can match places by, each with its type icon. */
function columnOptions(project: StudioProject): SelectOption<string>[] {
  const icons = { number: 'hash', date: 'calendar-blank', text: 'text-t' } as const;
  return profileColumns(project.spec).columns.map(({ field, type }) => ({
    value: field,
    label: field,
    icon: icons[type],
  }));
}

/** The place column selects: one for a one-part set, county then state for a two-part set. */
function PlaceColumns({
  project,
  set,
  mapPress,
}: {
  project: StudioProject;
  set: MapSet;
  mapPress: MapPress;
}) {
  const columns = project.geography?.match?.columns ?? [];
  const options = columnOptions(project);
  const refusal = mapPress.refusalFor(COLUMNS_CONTROL);
  // While a column change waits for the boundaries, the selects read "Loading {set}".
  const pending = mapPress.pendingFor(COLUMNS_CONTROL);
  const matchBy = (next: string[]) =>
    void mapPress.press(COLUMNS_CONTROL, { name: 'map.setMatchColumns', input: { columns: next } });
  const [first = null, second] = columns;
  if (set.keyParts === 1)
    return (
      <Field label="Places" error={refusal}>
        <Select
          label={pending ?? 'Places'}
          options={options}
          value={first}
          isDisabled={pending !== undefined}
          onChange={(column) => matchBy([column])}
        />
      </Field>
    );
  return (
    <>
      <Field label="County">
        <Select
          label={pending ?? 'County'}
          options={options}
          value={first}
          isDisabled={pending !== undefined}
          onChange={(county) => matchBy(second === undefined ? [county] : [county, second])}
        />
      </Field>
      <Field label="State" error={refusal}>
        <Select
          label={pending ?? 'State'}
          options={withNone(options, 'None')}
          value={toOption(second)}
          isDisabled={first === null || pending !== undefined}
          onChange={(option) => {
            const state = fromOption(option);
            if (first !== null) matchBy(state === undefined ? [first] : [first, state]);
          }}
        />
      </Field>
    </>
  );
}

/** Shown in place of Places on a symbol map placed by coordinates. */
const BY_COORDINATES = 'Symbols are placed by latitude and longitude.';

/** The help under "Map of" for uploaded boundaries. */
const UPLOADED_HELP = 'Your file. Its boundaries are saved in the chart.';

/** The map type of `project`'s chart, which an upload from Change keeps. */
function uploadTypeOf(project: StudioProject): UploadMapType {
  return deriveChartType(project.spec) === 'symbolMap' ? 'symbolMap' : 'choropleth';
}

/**
 * The set the map draws with Change (the geography picker, then `map.setGeography`, or the upload
 * dialog from its last row), the place column selects (`map.setMatchColumns`): one for a one-part
 * set, county then state for a two-part; and, on uploaded boundaries, the Region names select.
 */
export function GeographySection({ project }: GeographySectionProps): JSX.Element {
  const { commandDeps } = useEditor();
  const [dialog, setDialog] = useState<'picker' | 'upload'>();
  const memory = usePickerMemory();
  const close = () => {
    setDialog(undefined);
    memory.forget();
  };
  const mapPress = useMapPress();
  const set = mapSetOf(project);
  const uploaded = set.id === undefined;
  const help = uploaded ? UPLOADED_HELP : set.source && <SourceLine source={set.source} />;
  const type = uploadTypeOf(project);
  const byCoordinates =
    type === 'symbolMap' && coordinatesOf(project.spec as GeoMapSpec) !== undefined;
  return (
    <Section title="Geography" meta={uploaded ? 'Uploaded' : set.name}>
      <Field label="Map of" help={help}>
        <span
          className={`${uploaded ? 'type-data' : 'type-body'} min-w-0 flex-1 truncate text-ink`}
          title={set.name}
        >
          {set.name}
        </span>
        <Button onPress={() => setDialog('picker')}>Change</Button>
      </Field>
      {byCoordinates ? (
        <p className="type-caption text-muted">{BY_COORDINATES}</p>
      ) : (
        <PlaceColumns project={project} set={set} mapPress={mapPress} />
      )}
      {uploaded && <RegionNamesField project={project} mapPress={mapPress} />}
      <GeographyPicker
        isOpen={dialog === 'picker'}
        onClose={close}
        project={project}
        type={type}
        current={set.id}
        onChosen={(id, { columns }, signal) => changeSet(commandDeps, id, columns, signal)}
        onUpload={() => setDialog('upload')}
        memory={memory}
      />
      <UploadBoundaries
        isOpen={dialog === 'upload'}
        project={project}
        type={type}
        onBack={() => setDialog('picker')}
        onClose={close}
      />
    </Section>
  );
}
