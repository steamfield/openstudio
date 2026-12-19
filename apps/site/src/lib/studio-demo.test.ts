// @vitest-environment node
/** The landing demos' seam over core's real operations and OpenChart's static renderer. */
import { describe, expect, it } from 'vitest';
import {
  demoContext,
  type OperationCall,
  runOperation,
  type StudioProject,
  sampleProject,
  specFor,
  staticSvg,
  UnknownSampleError,
} from './studio-demo';

const TITLE = 'Amazon now outsells Apple and Meta combined';

/** Runs `calls` in order and returns each label with the last project. */
function play(project: StudioProject, calls: OperationCall[]) {
  const context = demoContext('desk', () => 0);
  const labels: string[] = [];
  let current = project;
  for (const call of calls) {
    const result = runOperation(current, call, context);
    if (!result.ok) throw new Error(result.message);
    labels.push(result.label);
    current = result.project;
  }
  return { labels, project: current };
}

describe('runOperation', () => {
  it("labels the hero's beats with the operations' own Undo labels", () => {
    const { labels, project } = play(sampleProject('line'), [
      { name: 'chartType.choose', input: { type: 'grouped-column' } },
      { name: 'chartType.choose', input: { type: 'line' } },
      { name: 'text.set', input: { key: 'title', text: TITLE } },
      { name: 'colors.setHighlight', input: { values: ['Amazon'] } },
    ]);
    expect(labels).toEqual([
      'Change chart type to Grouped column',
      'Change chart type to Line',
      `Set the title to “${TITLE}”`,
      'Highlight Amazon',
    ]);
    expect(project.chartType).toBe('line');
    expect(project.spec.chrome?.title).toBe(TITLE);
  });

  it('passes a refusal through with its own message and leaves the project alone', () => {
    const project = sampleProject('line');
    const before = structuredClone(project);
    expect(
      runOperation(project, { name: 'chart.explode', input: {} }, demoContext('desk')),
    ).toEqual({ ok: false, message: 'There is no operation named “chart.explode”.' });
    expect(
      runOperation(
        project,
        { name: 'colors.setHighlight', input: { values: 'Amazon' } },
        demoContext('desk'),
      ).ok,
    ).toBe(false);
    expect(project).toEqual(before);
  });
});

describe('demoContext', () => {
  it('counts ids up from the seed, so each play of a script gets the same ids', () => {
    const first = demoContext('annotate');
    const second = demoContext('annotate');
    expect([first.newId(), first.newId()]).toEqual(['annotate-1', 'annotate-2']);
    expect(second.newId()).toBe('annotate-1');
    expect(demoContext('annotate', () => 42).now()).toBe(42);
  });
});

describe('sampleProject', () => {
  it("starts a fresh project from core's sample, never sharing its spec", () => {
    const first = sampleProject('composition');
    const second = sampleProject('composition');
    expect(first.spec.chrome?.title).toBe('Fossil fuels still dominate the mix');
    expect(first.spec).not.toBe(second.spec);
    expect(first.recipe).toEqual([]);
  });

  it('refuses an unknown sample, naming the ones it has', () => {
    expect(() => sampleProject('pie' as never)).toThrow(UnknownSampleError);
    expect(() => sampleProject('pie' as never)).toThrow(
      'There is no sample named "pie". Use one of line, ranking, composition, distribution, change, map, table, narrative, relationship, small-multiples, record.',
    );
  });
});

describe('specFor and staticSvg', () => {
  it("sizes the project's spec to the width it is drawn at, without touching the project", () => {
    const project = sampleProject('line');
    const width = (spec: object) => ('width' in spec ? spec.width : undefined);
    expect(width(specFor(project, { width: 360 }))).toBe(360);
    expect(width(specFor(project))).toBeUndefined();
    expect(width(project.spec)).toBeUndefined();
  });

  it('draws the project as standalone SVG at the given width, with its title', () => {
    const svg = staticSvg(sampleProject('line'), { width: 640, height: 400, idPrefix: 'hero' });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('width="640"');
    expect(svg).toContain('Amazon pulls away from its peers');
  });
});
