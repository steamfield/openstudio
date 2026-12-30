/** Registers table Refine operations alongside map controls for joining and styling data. */

import {
  DIVERGING_PALETTES,
  type EncodingChannel,
  type GeoMapSpec,
  resolveNumberFormatter,
  SEQUENTIAL_PALETTES,
} from '@opendata-ai/openchart-core';
import { channelUnits } from '../chart-types/unit-defaults';
import { fieldChannel, visibleFields } from '../composition';
import { carryColorScale, readColorScale, recolorColorScale } from '../geography/color-scale';
import { REGION_KEY_FIELD } from '../geography/types';
import { andList, groupedValue } from '../geography/wording';
import { type StudioProject, updateSpec } from '../project';
import { paletteName } from '../refine/palettes';
import { withSavedSetting } from '../refine/saved-settings';
import { mapOf } from '../spec-kind';
import { callInput, defineOperation, readBoolean, readOptional, readString } from './define';
import { notAMap } from './map-input';
import { tableRefineOperations } from './refine-table';
import {
  type AnyOperationDef,
  type OperationDef,
  OperationInputError,
  type OperationName,
  OperationRefusedError,
} from './types';

function mapOperation<const N extends OperationName, Input, Call>({
  edit,
  ...definition
}: Pick<OperationDef<Input, N, Call>, 'name' | 'parse' | 'label'> & {
  callInput: Call | undefined;
  edit(spec: GeoMapSpec, input: Input, project: StudioProject): GeoMapSpec;
}): OperationDef<Input, N, Call> {
  return defineOperation({
    ...definition,
    run(project, input) {
      const spec = mapOf(project.spec);
      if (!spec) throw new OperationRefusedError(notAMap(project));
      const next = edit(spec, input, project);
      return next === spec ? project : updateSpec(project, next);
    },
  });
}

function readMapFormat(input: unknown): string | undefined {
  const format = readOptional(input, 'format', readString);
  if (format === undefined || resolveNumberFormatter(format)) return format;
  throw new OperationInputError(
    `“format” cannot use “${format}”. Choose a number format or use Automatic.`,
  );
}

function readMapPalette(input: unknown): string | undefined {
  const scheme = readOptional(input, 'scheme', readString);
  if (
    scheme === undefined ||
    Object.hasOwn(SEQUENTIAL_PALETTES, scheme) ||
    Object.hasOwn(DIVERGING_PALETTES, scheme)
  )
    return scheme;
  throw new OperationInputError(
    `“scheme” cannot use “${scheme}”. Choose a sequential or diverging map palette.`,
  );
}

function requireMapField(spec: GeoMapSpec, field: string): void {
  if (!visibleFields(spec).includes(field))
    throw new OperationRefusedError(
      `There is no “${field}” field in the map data. Choose a map field.`,
    );
}

/**
 * Refuses a measure that holds places rather than values: a column the map matches places on, or
 * the `Region id` column matching writes.
 * @throws {OperationRefusedError} Naming the column and asking for a column of values.
 */
function refusePlaceMeasure(project: StudioProject, field: string): void {
  if (field === REGION_KEY_FIELD)
    throw new OperationRefusedError(
      'Region id holds the matched regions. Choose a column of values to color by.',
    );
  if (project.geography?.match?.columns.includes(field))
    throw new OperationRefusedError(
      `The map matches places on ${field}. Choose a column of values to color by.`,
    );
}

/**
 * `spec` in the palette `scheme`. A stepped scale's class colors come from the palette, so they
 * are drawn again from the new one and the scale keeps its classes and breaks. An authored range
 * on any other scale gives way to the palette.
 * @throws {OperationRefusedError} When the measure is text, or the scale has a midpoint and the
 * new palette is not diverging, which OpenChart cannot draw.
 */
function inPalette(spec: GeoMapSpec, scheme: string | undefined): GeoMapSpec {
  const scale = mapMeasure(spec).scale ?? {};
  const diverging = scheme !== undefined && Object.hasOwn(DIVERGING_PALETTES, scheme);
  if (scale.domainMid !== undefined && !diverging) {
    const palette = scheme === undefined ? 'The automatic palette' : `The ${scheme} palette`;
    throw new OperationRefusedError(
      `${palette} has no midpoint, and this map's is ${scale.domainMid}. Clear the midpoint first.`,
    );
  }
  return recolorColorScale(spec, scheme);
}

function mapMeasure(spec: GeoMapSpec): EncodingChannel {
  const { color } = spec.encoding;
  if (color?.type === 'quantitative') return color;
  throw new OperationRefusedError('Choose a numeric map measure before changing this setting.');
}

function withMapColor(spec: GeoMapSpec, color: EncodingChannel): GeoMapSpec {
  return { ...spec, encoding: { ...spec.encoding, color } };
}

/** Table and map Refine operations, in registry order. */
export const refineTableMapOperations = [
  ...tableRefineOperations,
  mapOperation({
    name: 'map.setPlaceIdentifier',
    callInput: callInput<{ field: string }>(),
    parse: (input) => readString(input, 'field'),
    label: (field) => `Match map places by ${field}`,
    edit(spec, field) {
      requireMapField(spec, field);
      return { ...spec, encoding: { ...spec.encoding, key: { field, type: 'nominal' } } };
    },
  }),
  mapOperation({
    name: 'map.setFeatureIdentifier',
    callInput: callInput<{ idField: string }>(),
    parse: (input) => readString(input, 'idField').trim(),
    label: (idField) =>
      idField ? `Match map features by ${idField}` : 'Keep the map feature identifier',
    edit: (spec, idField) =>
      idField && idField !== (spec.geo.idField ?? 'id')
        ? { ...spec, geo: { ...spec.geo, idField } }
        : spec,
  }),
  defineOperation({
    name: 'map.setMeasure',
    callInput: callInput<{ field: string }>(),
    parse: (input) => readString(input, 'field'),
    label: (field) => `Set the map measure to ${field}`,
    run(project, field) {
      const spec = mapOf(project.spec);
      if (!spec) throw new OperationRefusedError(notAMap(project));
      requireMapField(spec, field);
      refusePlaceMeasure(project, field);
      if (spec.encoding.color?.field === field) return project;
      const color = channelUnits(fieldChannel(spec, field), project.columns);
      const next = updateSpec(
        withSavedSetting(project, 'steps', undefined),
        carryColorScale(spec, withMapColor(spec, color)),
      );
      const scale = project.refineSettings?.steps?.scale ?? readColorScale(spec);
      return scale?.mode === 'stepped' && scale.method === 'custom'
        ? {
            project: next,
            notice: `Removes the custom breaks ${andList(scale.breaks.map(groupedValue))}.`,
          }
        : next;
    },
  }),
  mapOperation({
    name: 'map.setFormat',
    callInput: callInput<{ format?: string | undefined }>(),
    parse: readMapFormat,
    label: (format) =>
      format === undefined
        ? 'Use the automatic map number format'
        : `Set the map number format to “${format}”`,
    edit: (spec, format) => withMapColor(spec, { ...mapMeasure(spec), format }),
  }),
  mapOperation({
    name: 'map.setPalette',
    callInput: callInput<{ scheme?: string | undefined }>(),
    parse: readMapPalette,
    label: (scheme) =>
      scheme === undefined
        ? 'Use the automatic map palette'
        : `Set the map palette to ${paletteName(scheme)}`,
    edit: inPalette,
  }),
  mapOperation({
    name: 'map.setZoom',
    callInput: callInput<{ zoom: boolean }>(),
    parse: (input) => readBoolean(input, 'zoom'),
    label: (zoom) => (zoom ? 'Let readers zoom the map' : 'Stop readers zooming the map'),
    edit: (spec, zoom) => ({ ...spec, geo: { ...spec.geo, zoom } }),
  }),
] as const satisfies readonly AnyOperationDef[];
