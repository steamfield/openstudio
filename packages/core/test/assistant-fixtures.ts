import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { DataRow } from '@opendata-ai/openchart-core';
import { parseProject, prepareProject } from '../src/project';
import { APP_VERSION } from '../src/project-format/version';

// These are the shipped evaluation cases; context tests must describe those exact authored inputs.
// Only the version is this build's, since every save writes it and a release changes it.
export function fixture(name: 'revenue' | 'revenue-bars' | 'visits') {
  const project = parseProject(
    readFileSync(
      path.join(import.meta.dirname, '../src/evaluation/fixtures', `${name}.studio.json`),
      'utf8',
    ),
  );
  return { ...project, writtenBy: APP_VERSION };
}

export function withRows(rows: DataRow[]) {
  const project = fixture('visits');
  return prepareProject({ ...project, source: rows }, []);
}
