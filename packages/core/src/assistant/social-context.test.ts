/** Assistant context: the bounded list of a chart's size-specific layout choices. */
import { describe, expect, it } from 'vitest';
import { fixture } from '../../test/assistant-fixtures';
import type { StudioProject } from '../project';
import { type SocialLayout, socialBreakpoint } from '../social-layout';
import { customSocialTarget, SOCIAL_TARGETS } from '../social-sizes';
import { chartOf } from '../spec-kind';
import { buildAssistantContext, renderContext } from './context';
import { SOCIAL_CONTEXT_HEADING, SOCIAL_CONTEXT_LIMITS } from './social-context';

const [portrait, , , linkedin] = SOCIAL_TARGETS;

function customTarget(index: number) {
  const suffix = index.toString(16).padStart(12, '0');
  return customSocialTarget(
    `custom:0f8fad5b-d9cb-469f-a165-${suffix}`,
    `Size ${index}`,
    1000 + index,
    800,
  );
}

function withLayouts(layouts: SocialLayout[], legendShown = true): StudioProject {
  const project = fixture('visits');
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('The visits fixture is a chart.');
  return {
    ...project,
    spec: { ...chart, legend: { ...chart.legend, show: legendShown } },
    socialLayouts: layouts,
  };
}

describe('social sizes in the assistant context', () => {
  it('lists nothing for a chart with no size-specific choices', () => {
    const context = buildAssistantContext(fixture('visits'), { sendRows: false });
    expect(Object.hasOwn(context, 'social')).toBe(false);
    expect(renderContext(context)).not.toContain('Social sizes');
  });

  it('lists each adjusted size with its saved definition and only the fields it changes', () => {
    const project = withLayouts([
      { target: portrait, noteOffsets: [{ annotationId: 'peak', dx: 8, dy: -16 }] },
      { target: linkedin, legendPosition: 'auto' },
    ]);
    const context = buildAssistantContext(project, { sendRows: false });
    expect(context.social).toEqual({
      sizes: [
        { target: portrait, noteOffsets: [{ annotationId: 'peak', dx: 8, dy: -16 }] },
        { target: linkedin, legendPosition: 'auto' },
      ],
    });
    const summary = renderContext(context);
    expect(summary).toContain(
      'In Visualize, choose Social to change or reset placements for one size.',
    );
    expect(summary).not.toContain('social.setNoteOffset');
    expect(summary).toContain(`${SOCIAL_CONTEXT_HEADING}\n${JSON.stringify(context.social)}`);
  });

  it('marks a saved legend position dormant while the shared chart hides its legend', () => {
    const project = withLayouts(
      [
        { target: portrait, legendPosition: 'bottom' },
        { target: linkedin, noteOffsets: [{ annotationId: 'peak', dx: 0, dy: 0 }] },
      ],
      false,
    );
    expect(buildAssistantContext(project, { sendRows: false }).social).toEqual({
      sizes: [
        { target: portrait, legendPosition: 'bottom', legendStatus: 'hidden globally' },
        { target: linkedin, noteOffsets: [{ annotationId: 'peak', dx: 0, dy: 0 }] },
      ],
    });
  });

  it('reports conflicts and visibility from the target breakpoint', () => {
    const layout: SocialLayout = {
      target: portrait,
      legendPosition: 'bottom',
      noteOffsets: [{ annotationId: 'peak', dx: 0, dy: 0 }],
    };
    const project = withLayouts([layout]);
    const chart = chartOf(project.spec);
    if (!chart) throw new Error('The visits fixture is a chart.');
    const key = socialBreakpoint(portrait);
    const context = (show: boolean, position?: 'right') =>
      buildAssistantContext(
        {
          ...project,
          spec: {
            ...chart,
            legend: { show: !show },
            overrides: { [key]: { legend: { show, position }, annotations: [] } },
          },
        },
        { sendRows: false },
      ).social;
    expect(context(false, 'right')).toEqual({
      sizes: [
        {
          ...layout,
          legendStatus: 'hidden globally',
          noteStatus: 'responsive notes replace the shared list',
        },
      ],
    });
    expect(context(true, 'right')).toEqual({
      sizes: [
        {
          ...layout,
          legendStatus: 'responsive position conflicts',
          noteStatus: 'responsive notes replace the shared list',
        },
      ],
    });
    expect(context(true)).toEqual({
      sizes: [{ ...layout, noteStatus: 'responsive notes replace the shared list' }],
    });
  });

  it('cuts sizes and note offsets to the listed limits and counts the rest', () => {
    const notes = Array.from({ length: SOCIAL_CONTEXT_LIMITS.notesPerSize + 3 }, (_, index) => ({
      annotationId: `note-${index}`,
      dx: index,
      dy: -index,
    }));
    const targets = [
      ...SOCIAL_TARGETS,
      ...Array.from({ length: SOCIAL_CONTEXT_LIMITS.sizes - SOCIAL_TARGETS.length + 2 }, (_, i) =>
        customTarget(i),
      ),
    ];
    const project = withLayouts([
      { target: targets[0], noteOffsets: notes },
      ...targets.slice(1).map((target) => ({ target, legendPosition: 'top' as const })),
    ]);
    expect(buildAssistantContext(project, { sendRows: false }).social).toEqual({
      sizes: [
        {
          target: targets[0],
          noteOffsets: notes.slice(0, SOCIAL_CONTEXT_LIMITS.notesPerSize),
          noteOffsetsOmitted: 3,
        },
        ...targets
          .slice(1, SOCIAL_CONTEXT_LIMITS.sizes)
          .map((target) => ({ target, legendPosition: 'top' })),
      ],
      sizesOmitted: 2,
    });
  });
});
