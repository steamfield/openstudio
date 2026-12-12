/** Pasted projects without loading the gallery generator or its seeded data builders. */
import { importDelimited } from '../../src/document';
import { tableProject } from '../../src/new-chart';
import type { StudioProject } from '../../src/project';
import type { ThemeInput } from '../../src/theme/types';
import { sequentialIds } from './ids';
import type { GeneratedTable } from './table-core';

/** The project a real paste makes, with deterministic identities for unpinned rows. */
export function pastedProject(table: GeneratedTable, theme?: ThemeInput): StudioProject {
  return tableProject(importDelimited(table.csv, sequentialIds('row')), theme);
}
