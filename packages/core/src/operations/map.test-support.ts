/** Helpers and fixtures shared by the map operations tests beside it. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { expect } from 'vitest';
import { LOADED_SETS } from '../../test/fixtures/map-geographies';
import { okResult } from '../../test/fixtures/operation-assertions';
import { needsGeography } from '../geography/reference';
import type { GeographyLookup } from '../geography/types';
import { parseProject, type StudioProject, serializeProject } from '../project';
import { mapOf } from '../spec-kind';
import { applyOperation } from './apply';
import type { OperationName, OperationResult } from './types';

export const NO_SETS: GeographyLookup = () => undefined;

export function run(
  project: StudioProject,
  name: OperationName,
  input: unknown,
  geography: GeographyLookup = LOADED_SETS,
): OperationResult {
  return applyOperation(project, { name, input }, { now: () => 0, newId: () => 'id', geography });
}

/** The shared okResult over this file's `run`, which adds the loaded map sets. */
export function applied(
  project: StudioProject,
  name: OperationName,
  input: unknown,
  geography?: GeographyLookup,
): { project: StudioProject; label: string } {
  return okResult(run(project, name, input, geography), name);
}

export function regionKeys(project: StudioProject): unknown[] {
  return (project.spec.data as DataRow[]).map((row) => row['Region id']);
}

export function scaleOf(project: StudioProject) {
  const map = mapOf(project.spec);
  if (!map) throw new Error('Expected a map.');
  return map.encoding.color?.scale;
}

/** A scale split into its color range and everything else, so the rest can be compared whole. */
export function splitRange(scale: ReturnType<typeof scaleOf>) {
  const { range, ...rest } = scale ?? {};
  return { rest, range };
}

export function rejectedAs(result: OperationResult, reason: 'refused' | 'input') {
  expect(result).toMatchObject({ ok: false, reason });
}

/** The project as a reader's library holds it: saved without boundaries, opened without them. */
export function unattached(project: StudioProject): StudioProject {
  const reopened = parseProject(serializeProject(project));
  expect(needsGeography(reopened)).toBe(
    project.geography?.source.kind === 'bundled' ? project.geography.source.id : undefined,
  );
  return reopened;
}

export function refused(message: string) {
  return { ok: false, reason: 'refused', message };
}
