/** Validate inactive chart options before an author can restore them. */
import { validateSpec } from '@opendata-ai/openchart-engine';
import { ProjectFormatError } from '../errors';
import { checkGeography } from '../geography/reference';
import { readColorScaleInput } from '../operations/map-input';
import { OperationInputError } from '../operations/types';
import { isPlainObject, isPlainObjectList, isStringList } from './fields';

function validUnit(name: string, value: unknown) {
  if (name === 'annotations')
    return (
      isPlainObjectList(value) &&
      value.every(
        ({ index, note, view }) =>
          typeof index === 'number' &&
          Number.isSafeInteger(index) &&
          index >= 0 &&
          isPlainObject(note) &&
          typeof note.id === 'string' &&
          (view === undefined || view === 'compact' || view === 'medium' || view === 'full'),
      ) &&
      validateSpec({
        mark: 'bar',
        data: [{ category: 'A', amount: 1 }],
        encoding: {
          x: { field: 'category', type: 'nominal' },
          y: { field: 'amount', type: 'quantitative' },
        },
        annotations: value.map((entry) => entry.note),
      }).valid
    );
  if (name === 'tickStep') return typeof value === 'number' && Number.isFinite(value) && value > 0;
  if (name === 'range')
    return (
      isPlainObject(value) &&
      Object.entries(value).every(([key, end]) =>
        key === 'domain'
          ? Array.isArray(end) && end.every(Number.isFinite)
          : (key === 'domainMin' || key === 'domainMax') && Number.isFinite(end),
      )
    );
  if (name === 'labels' || name === 'endpointLabels')
    return (
      isPlainObject(value) &&
      Object.entries(value).every(
        ([option, text]) =>
          ['prefix', 'suffix', 'format'].includes(option) && typeof text === 'string',
      )
    );
  return (
    ['field', 'labelPrefix', 'labelSuffix', 'channelFormat'].includes(name) &&
    typeof value === 'string'
  );
}

function validSetting(key: string, setting: unknown): boolean {
  if (!isPlainObject(setting)) return false;
  if (key === 'matches') {
    for (const [id, match] of Object.entries(setting))
      checkGeography({ source: { kind: 'bundled', id }, match });
    return true;
  }
  if (typeof setting.field !== 'string') return false;
  if (key === 'picked') return isStringList(setting.names);
  if (key === 'format') return typeof setting.value === 'string';
  if (key === 'units')
    return Object.entries(setting).every(([name, value]) => validUnit(name, value));
  if (key === 'steps') {
    const model = readColorScaleInput(setting.scale);
    return (
      model.mode === 'stepped' &&
      (model.method !== 'custom' ||
        model.breaks.every((value, i) => !i || value > model.breaks[i - 1]))
    );
  }
  if (key === 'x' || key === 'y') {
    if (!isPlainObject(setting.axis)) return false;
    return validOptions(setting.axis);
  }
  if (key !== 'colors') return false;
  const { paint, color } = setting;
  if (
    paint !== undefined &&
    (!isPlainObject(paint) ||
      Object.entries(paint).some(
        ([name, value]) => !['fill', 'stroke'].includes(name) || typeof value !== 'string',
      ))
  )
    return false;
  return (
    color === undefined || (isPlainObject(color) && validOptions(undefined, color, setting.field))
  );
}

// Check nested OpenChart options against the engine's schema, including conditional colors.
function validOptions(axis?: unknown, color?: unknown, category = 'category') {
  return validateSpec({
    mark: 'bar',
    data: [{ [category]: 'A', amount: 1 }],
    encoding: {
      x: { field: category, type: 'nominal' },
      y: { field: 'amount', type: 'quantitative', ...(axis ? { axis } : {}) },
      ...(color ? { color } : {}),
    },
  }).valid;
}

/** @throws {ProjectFormatError} When a hidden control has malformed options. */
export function checkRefineSettings(settings: unknown) {
  const message = 'Invalid saved chart settings.';
  try {
    if (
      isPlainObject(settings) &&
      Object.entries(settings).every(([key, value]) => validSetting(key, value))
    )
      return;
  } catch (cause) {
    if (!(cause instanceof OperationInputError || cause instanceof ProjectFormatError)) throw cause;
    throw new ProjectFormatError(message, { cause });
  }
  throw new ProjectFormatError(message);
}
