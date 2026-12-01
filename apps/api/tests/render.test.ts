/** Proves the project parser and OpenChart's direct static renderer run under Bun without a DOM. */
import { expect, test } from 'bun:test';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { parseProject } from '@openstudio/core/project';
import { APP_VERSION } from '@openstudio/core/project-format/version';

test('project parsing and static SVG rendering work without DOM globals', () => {
  expect(typeof document).toBe('undefined');
  expect(typeof window).toBe('undefined');
  const spec = {
    mark: 'bar' as const,
    data: [
      { category: 'A', value: 4 },
      { category: 'B', value: 7 },
    ],
    encoding: {
      x: { field: 'category', type: 'nominal' as const },
      y: { field: 'value', type: 'quantitative' as const },
    },
    chrome: { title: 'Rendered under Bun' },
  };
  const project = parseProject(
    JSON.stringify({
      format: 'openchart-studio',
      version: 2,
      writtenBy: APP_VERSION,
      chartType: 'column',
      spec,
      source: spec.data,
      recipe: [],
    }),
  );
  expect(project).toEqual({
    format: 'openchart-studio',
    version: 2,
    writtenBy: APP_VERSION,
    chartType: 'column',
    spec,
    source: spec.data,
    recipe: [],
  });
  if ('type' in project.spec) throw new Error('Expected a chart');
  const svg = renderStaticSVG(project.spec, { width: 320, height: 200, idPrefix: 'bun-proof' });
  expect(svg).toMatch(/^<svg[\s\S]*<\/svg>$/);
  expect(svg).toContain('Rendered under Bun');
  expect(svg).not.toContain('NaN');
  expect(svg).toBe(renderStaticSVG(spec, { width: 320, height: 200, idPrefix: 'bun-proof' }));
});
