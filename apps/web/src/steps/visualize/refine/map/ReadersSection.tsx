/**
 * Refine's Readers section for a choropleth and a symbol map: which columns a reader's tooltip
 * lists (`map.setTooltip`), the map's keys (`map.setKeys`: a symbol map's size and color keys, a
 * choropleth's legend) and "Let readers zoom" (`map.setZoom`). Laid out by the `MapSymbols`
 * board's Readers screen; every control reads the spec on every render.
 *
 * OpenChart draws a symbol map's size and color keys together, so while both exist one switch
 * shows them both. A tooltip column ships with the map's data, which the Tooltip's help says. With
 * no column chosen the Tooltip reads "Default" and its help names what OpenChart's default shows.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { isSymbolMap } from '@openstudio/core/geography/predicates';
import {
  defaultTooltipLine,
  mapKeys,
  mapTooltipColumns,
  mapTooltipFields,
} from '@openstudio/core/operations/map-readers';
import type { OperationCall, OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import { type JSX, useId } from 'react';
import { MultiSelect, Section, Switch } from '../../../../ui';
import { type MapPress, useMapPress } from './match/use-map-press';

/** Props for {@link ReadersSection}. */
export interface ReadersSectionProps {
  /** The map being refined. */
  project: StudioProject;
  /** The operations core lists for this section. */
  operations: readonly OperationName[];
}

const TOOLTIP_HELP = 'Shown columns are included in the data readers can download.';
const NO_SIZE_KEY = 'Size symbols by a column to show a size key.';
const NO_COLOR_KEY = 'Color symbols by a column to show a color key.';
const NO_LEGEND = 'Choose a value in Color to show a legend.';

/** A switch with the reason it is off beside it when it cannot be used. */
function KeySwitch({
  label,
  value,
  reason,
  onChange,
}: {
  label: string;
  value: boolean | undefined;
  reason: string;
  onChange(value: boolean): void;
}) {
  const id = useId();
  return (
    <div className="grid">
      <Switch
        label={label}
        value={value ?? false}
        isDisabled={value === undefined}
        aria-describedby={value === undefined ? id : undefined}
        onChange={onChange}
      />
      {value === undefined && (
        <p id={id} className="type-caption text-muted">
          {reason}
        </p>
      )}
    </div>
  );
}

/** The key switches a map of its kind draws. */
function Keys({ map, press }: { map: GeoMapSpec; press(call: OperationCall): void }) {
  const keys = mapKeys(map);
  const set = (input: { size?: boolean; color?: boolean }) => press({ name: 'map.setKeys', input });
  if (!isSymbolMap(map))
    return (
      <KeySwitch
        label="Legend"
        value={keys.color}
        reason={NO_LEGEND}
        onChange={(color) => set({ color })}
      />
    );
  if (keys.size !== undefined && keys.color !== undefined)
    return (
      <KeySwitch
        label="Size and color keys"
        value={keys.size}
        reason=""
        onChange={(shown) => set({ size: shown, color: shown })}
      />
    );
  return (
    <>
      <KeySwitch
        label="Size key"
        value={keys.size}
        reason={NO_SIZE_KEY}
        onChange={(size) => set({ size })}
      />
      <KeySwitch
        label="Color key"
        value={keys.color}
        reason={NO_COLOR_KEY}
        onChange={(color) => set({ color })}
      />
    </>
  );
}

/** The section's controls for `map`. */
function ReaderControls({ map, mapPress }: { map: GeoMapSpec; mapPress: MapPress }) {
  const available = mapTooltipColumns(map);
  const chosen = mapTooltipFields(map);
  const press = (control: string) => (call: OperationCall) => void mapPress.press(control, call);
  const refusal = ['tooltip', 'keys', 'zoom']
    .map((control) => mapPress.refusalFor(control))
    .find((message) => message !== undefined);
  return (
    <>
      <MultiSelect
        label="Tooltip"
        options={available.map((field) => ({ id: field, name: field }))}
        selected={chosen}
        emptyText="Default"
        description={chosen.length ? TOOLTIP_HELP : `${defaultTooltipLine(map)} ${TOOLTIP_HELP}`}
        onChange={(next) => press('tooltip')({ name: 'map.setTooltip', input: { fields: next } })}
      />
      <Keys map={map} press={press('keys')} />
      <Switch
        label="Let readers zoom"
        value={Boolean(map.geo.zoom)}
        onChange={(zoom) => press('zoom')({ name: 'map.setZoom', input: { zoom } })}
      />
      {refusal && (
        <p role="alert" className="type-caption text-danger">
          {refusal}
        </p>
      )}
    </>
  );
}

/** The Readers section, summarized as the boards write it for each map type. */
export function ReadersSection({ project }: ReadersSectionProps): JSX.Element {
  const mapPress = useMapPress();
  const map = mapOf(project.spec);
  const meta = map && isSymbolMap(map) ? 'Tooltips and keys' : 'Tooltips and legend';
  return (
    <Section title="Readers" meta={meta} defaultExpanded={false}>
      {map && <ReaderControls map={map} mapPress={mapPress} />}
    </Section>
  );
}
