import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { after as applied } from '../../test/fixtures/broken-recipe';
import { newProject, type StudioProject } from '../project';
import { shippedData } from '../shipped-data';

/** A column hidden on a sample project, whose `sourceFields` name only some of its columns. */

function tableSample(): StudioProject {
  const pattern = referencePatterns.find(({ id }) => id === 'table');
  if (!pattern) throw new Error('The table sample is missing from the reference patterns.');
  return newProject(structuredClone(pattern.spec));
}

/** The source columns in row order, without the row identity. */
function sourceColumns(project: StudioProject): string[] {
  return Object.keys(project.source[0]).filter((key) => key !== project.sourceKey);
}

/** The headings `project.columns` marks hidden. */
function hiddenHeadings(project: StudioProject): string[] {
  return Object.entries(project.columns ?? {})
    .filter(([, meta]) => meta.hidden === true)
    .map(([heading]) => heading);
}

describe('hidden columns through the header row on a sample project', () => {
  it('keeps flows hidden at its position when the header row is off and again when it is on', () => {
    const start = tableSample();
    const position = sourceColumns(start).indexOf('flows');
    expect(position).toBeGreaterThanOrEqual(0);
    const hidden = applied(start, 'data.setColumnHidden', { column: 'flows', hidden: true });

    const off = applied(hidden, 'data.setHeaderRow', { on: false });
    const numbered = sourceColumns(off).map((_heading, at) => `Column ${at + 1}`);
    expect(sourceColumns(off)).toEqual(numbered);
    expect(hiddenHeadings(off)).toEqual([`Column ${position + 1}`]);
    expect(shippedData(off).columns).toEqual(
      numbered.filter((heading) => heading !== `Column ${position + 1}`),
    );

    const on = applied(off, 'data.setHeaderRow', { on: true });
    expect(sourceColumns(on)).toEqual(sourceColumns(start));
    expect(hiddenHeadings(on)).toEqual(['flows']);
    expect(shippedData(on).columns).not.toContain('flows');
  });
});
