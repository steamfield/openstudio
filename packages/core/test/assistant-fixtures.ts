import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { DataRow } from '@opendata-ai/openchart-core';
import { parseProject, prepareProject } from '../src/project';

// These are the shipped evaluation cases; context tests must describe those exact authored inputs.
export function fixture(name: 'revenue' | 'revenue-bars' | 'visits') {
  return parseProject(
    readFileSync(
      path.join(import.meta.dirname, '../src/evaluation/fixtures', `${name}.studio.json`),
      'utf8',
    ),
  );
}

export function withRows(rows: DataRow[]) {
  const project = fixture('visits');
  return prepareProject({ ...project, source: rows }, []);
}
