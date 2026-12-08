/** Shape checks for project envelope fields: plain objects, lists, and the reserved, geography and publishing fields. */

import { ProjectFormatError } from '../errors';
import { checkGeography } from '../geography/reference';
import { checkDataOrigin } from './data-origin';

const RESERVED_OBJECTS = ['columns', 'linkedSource', 'tables'];

/** Whether a value is a plain object suitable for a project field. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Whether every item in a list is a plain object. */
export function isPlainObjectList(value: unknown): value is Record<string, unknown>[] {
  if (!Array.isArray(value)) return false;
  for (const item of value) {
    if (!isPlainObject(item)) return false;
  }
  return true;
}

/** Whether every item in a list is text. */
export function isStringList(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false;
  for (const item of value) {
    if (typeof item !== 'string') return false;
  }
  return true;
}

/**
 * Check the publishing policy, the map's geography and the reserved fields carried into version 2.
 * @throws {ProjectFormatError} When an extension has the wrong shape, naming the field.
 */
export function checkProjectExtensions(project: Record<string, unknown>): void {
  for (const key of RESERVED_OBJECTS) {
    const field = project[key];
    if (field === undefined) continue;
    if (!isPlainObject(field) || (key === 'columns' && !Object.values(field).every(isPlainObject)))
      throw new ProjectFormatError(`The project's "${key}" field must be an object.`);
  }
  const { theme } = project;
  if (theme !== undefined) {
    if (!isPlainObject(theme))
      throw new ProjectFormatError(`The project's "theme" field must be an object.`);
    if (theme.ref !== undefined) {
      if (!isPlainObject(theme.ref))
        throw new ProjectFormatError(`The project's "theme.ref" field must be an object.`);
      for (const key of ['id', 'name']) {
        if (typeof theme.ref[key] !== 'string')
          throw new ProjectFormatError(`The project's "theme.ref.${key}" field must be text.`);
      }
    }
    if (theme.darkMode !== undefined && typeof theme.darkMode !== 'string')
      throw new ProjectFormatError(`The project's "theme.darkMode" field must be text.`);
  }
  if (project.story !== undefined && !isPlainObjectList(project.story))
    throw new ProjectFormatError(`The project's "story" field must be a list of objects.`);

  if (project.geography !== undefined) checkGeography(project.geography);

  // An explicit null is a malformed origin, so only undefined counts as absent.
  if (project.dataOrigin !== undefined) checkDataOrigin(project.dataOrigin);

  const { published } = project;
  if (
    published !== undefined &&
    (!isPlainObject(published) ||
      (published.columns !== 'chart' && !isStringList(published.columns)) ||
      (published.getTheData !== undefined && !isStringList(published.getTheData)))
  )
    throw new ProjectFormatError(
      `The project's "published" field must name the columns to publish.`,
    );
}
