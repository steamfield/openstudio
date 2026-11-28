/** Registers table Refine operations alongside map controls for joining and styling data. */

import {
  DIVERGING_PALETTES,
  type EncodingChannel,
  type GeoMapSpec,
  resolveNumberFormatter,
  SEQUENTIAL_PALETTES,
} from '@opendata-ai/openchart-core';
import { fieldChannel, visibleFields } from '../composition';
import { updateSpec } from '../project';
import { mapOf } from '../spec-kind';
import { defineOperation, readBoolean, readString } from './define';
import { tableRefineOperations } from './refine-table';
import {
  type AnyOperationDef,
  type OperationDef,
  OperationInputError,
  OperationRefusedError,
} from './types';

function mapOperation<Input>({
  edit,
  ...definition
}: Pick<OperationDef<Input>, 'name' | 'parse' | 'label'> & {
  edit(spec: GeoMapSpec, input: Input): GeoMapSpec;
}): OperationDef<Input> {
  return defineOperation({
    ...definition,
    run(project, input) {
      const spec = mapOf(project.spec);
      if (!spec) throw new OperationRefusedError('This setting applies to maps.');
      const next = edit(spec, input);
      return next === spec ? project : updateSpec(project, next);
    },
  });
}

function readOptionalString(input: unknown, field: string): string | undefined {
  if (typeof input === 'object' && input !== null && !Array.isArray(input)) {
    if (!Object.hasOwn(input, field) || Reflect.get(input, field) === undefined) return undefined;
  }
  return readString(input, field);
}

function readMapFormat(input: unknown): string | undefined {
  const format = readOptionalString(input, 'format');
  if (format === undefined || resolveNumberFormatter(format)) return format;
  throw new OperationInputError(
    `“format” cannot use “${format}”. Choose a number format or use Automatic.`,
  );
}

function readMapPalette(input: unknown): string | undefined {
  const scheme = readOptionalString(input, 'scheme');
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

function mapMeasure(spec: GeoMapSpec): EncodingChannel {
  const { color } = spec.encoding;
  if (color?.type === 'quantitative') return color;
  throw new OperationRefusedError('Choose a numeric map measure before changing this setting.');
}

function withMapColor(spec: GeoMapSpec, color: EncodingChannel): GeoMapSpec {
  return { ...spec, encoding: { ...spec.encoding, color } };
}

/** Table and map Refine operations, in registry order. */
export const refineTableMapOperations: readonly AnyOperationDef[] = [
  ...tableRefineOperations,
  mapOperation({
    name: 'map.setPlaceIdentifier',
    parse: (input) => readString(input, 'field'),
    label: (field) => `Match map places by ${field}`,
    edit(spec, field) {
      requireMapField(spec, field);
      return { ...spec, encoding: { ...spec.encoding, key: { field, type: 'nominal' } } };
    },
  }),
  mapOperation({
    name: 'map.setFeatureIdentifier',
    parse: (input) => readString(input, 'idField').trim(),
    label: (idField) =>
      idField ? `Match map features by ${idField}` : 'Keep the map feature identifier',
    edit: (spec, idField) =>
      idField && idField !== (spec.geo.idField ?? 'id')
        ? { ...spec, geo: { ...spec.geo, idField } }
        : spec,
  }),
  mapOperation({
    name: 'map.setMeasure',
    parse: (input) => readString(input, 'field'),
    label: (field) => `Set the map measure to ${field}`,
    edit(spec, field) {
      requireMapField(spec, field);
      return withMapColor(spec, fieldChannel(spec, field, spec.encoding.color));
    },
  }),
  mapOperation({
    name: 'map.setFormat',
    parse: readMapFormat,
    label: (format) =>
      format === undefined
        ? 'Use the automatic map number format'
        : `Set the map number format to “${format}”`,
    edit: (spec, format) => withMapColor(spec, { ...mapMeasure(spec), format }),
  }),
  mapOperation({
    name: 'map.setPalette',
    parse: readMapPalette,
    label: (scheme) =>
      scheme === undefined ? 'Use the automatic map palette' : `Set the map palette to ${scheme}`,
    edit(spec, scheme) {
      const color = mapMeasure(spec);
      return withMapColor(spec, { ...color, scale: { ...color.scale, scheme, range: undefined } });
    },
  }),
  mapOperation({
    name: 'map.setZoom',
    parse: (input) => readBoolean(input, 'zoom'),
    label: (zoom) => `${zoom ? 'Allow' : 'Disable'} map readers to zoom and pan`,
    edit: (spec, zoom) => ({ ...spec, geo: { ...spec.geo, zoom } }),
  }),
];
