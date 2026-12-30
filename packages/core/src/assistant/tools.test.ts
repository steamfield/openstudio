import { describe, expect, it } from 'vitest';
import { operations, registryOf } from '../operations/registry';
import { CANDIDATE_TOOL } from './candidate';
import { COMPUTE_TOOL } from './compute-schema';
import { FIND_DATA_TOOLS } from './find-data';
import type { ToolSpec, ToolSpecs } from './json-schema';
import { SUGGEST_TOOL } from './suggest';
import { COMPARE_TOOL } from './tool-specs/compare';
import { mergeToolSpecs, TOOL_SPECS } from './tool-specs/index';
import {
  assistantTools,
  editorAssistantTools,
  toolName,
  toolOperation,
  WONT_EXPOSE,
} from './tools';

const sampleSpec = (description: string): ToolSpec => ({
  description,
  input: { type: 'object', properties: { value: { type: 'string' } }, additionalProperties: false },
  examples: { accepted: [{ value: 'a' }, { value: 'b' }], rejected: [{ value: 1 }, {}] },
});

describe('assistant tools', () => {
  it('converts operation names to provider tool names by replacing every dot with an underscore', () => {
    expect(toolName('axis.setTitle')).toBe('axis_setTitle');
    expect(toolName('tableColumn.setCellVisualization')).toBe('tableColumn_setCellVisualization');
    expect(toolName('area.sub.action')).toBe('area_sub_action');
  });

  it('builds tools in registry order and skips operations without specs', () => {
    const smallRegistry = registryOf([
      operations['axis.setTitle'],
      operations['text.set'],
      operations['layout.setMotion'],
    ]);
    const motionSpec = sampleSpec('Toggle chart motion.');
    const axisSpec = sampleSpec('Set an axis title.');
    const specs: ToolSpecs = {
      'layout.setMotion': motionSpec,
      'axis.setTitle': axisSpec,
    };

    expect(assistantTools(smallRegistry, specs)).toEqual([
      {
        name: 'axis_setTitle',
        operation: 'axis.setTitle',
        description: axisSpec.description,
        input: axisSpec.input,
      },
      {
        name: 'layout_setMotion',
        operation: 'layout.setMotion',
        description: motionSpec.description,
        input: motionSpec.input,
      },
    ]);
  });

  it('throws naming the operation when a spec names an operation outside the registry', () => {
    const smallRegistry = registryOf([operations['axis.setTitle']]);
    const specs: ToolSpecs = {
      'axis.setTitle': sampleSpec('Set an axis title.'),
      'axis.nonExistent': sampleSpec('Not registered.'),
    };

    expect(() => assistantTools(smallRegistry, specs)).toThrow(/axis\.nonExistent/);
  });

  it('resolves a tool name back to its operation or returns undefined for an unknown name', () => {
    const smallRegistry = registryOf([operations['axis.setTitle'], operations['layout.setMotion']]);
    const tools = assistantTools(smallRegistry, {
      'axis.setTitle': sampleSpec('Set an axis title.'),
      'layout.setMotion': sampleSpec('Toggle chart motion.'),
    });

    expect(toolOperation('axis_setTitle', tools)).toBe('axis.setTitle');
    expect(toolOperation('layout_setMotion', tools)).toBe('layout.setMotion');
    expect(toolOperation('unknown_tool', tools)).toBeUndefined();
  });

  it('merges disjoint tool spec maps and throws naming the duplicate on collision', () => {
    const first = sampleSpec('First spec.');
    const second = sampleSpec('Second spec.');

    expect(mergeToolSpecs({ 'axis.setTitle': first }, { 'layout.setMotion': second })).toEqual({
      'axis.setTitle': first,
      'layout.setMotion': second,
    });

    expect(() => mergeToolSpecs({ 'axis.setTitle': first }, { 'axis.setTitle': second })).toThrow(
      /axis\.setTitle/,
    );
  });

  it('lists only registered operations in WONT_EXPOSE', () => {
    const unregistered = WONT_EXPOSE.filter((name) => !Object.hasOwn(operations, name));
    expect(unregistered).toEqual([]);
  });

  it('separates size adjustments from shared edits', () => {
    const agentTools = assistantTools();
    const held = agentTools.filter((tool) => tool.operation.startsWith('social.'));
    expect(editorAssistantTools('size')).toEqual(held);
    expect(held.map((tool) => tool.operation).sort()).toEqual([
      'social.reset',
      'social.setLegendPosition',
      'social.setNoteOffset',
    ]);
    expect(
      editorAssistantTools()
        .map((tool) => tool.operation)
        .filter((name) => ['map.setSymbols', 'map.setTooltip', 'map.setKeys'].includes(name)),
    ).toEqual(['map.setSymbols', 'map.setTooltip', 'map.setKeys']);
    expect(editorAssistantTools()).toEqual(
      agentTools.filter((tool) => !tool.operation.startsWith('social.')),
    );
  });

  it('gives no WONT_EXPOSE operation a spec in TOOL_SPECS', () => {
    const exposedExcluded = WONT_EXPOSE.filter((name) => Object.hasOwn(TOOL_SPECS, name));
    expect(exposedExcluded).toEqual([]);
  });

  it('accounts for every registered operation with a tool spec or WONT_EXPOSE', () => {
    const unaccounted = Object.keys(operations).filter(
      (name) =>
        !Object.hasOwn(TOOL_SPECS, name) && !WONT_EXPOSE.some((excluded) => excluded === name),
    );
    expect(unaccounted).toEqual([]);
  });
});

/** Every `pattern` in a schema, at any depth. */
function patternsIn(value: unknown): string[] {
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) =>
    key === 'pattern' && typeof child === 'string' ? [child] : patternsIn(child),
  );
}

it('anchors every tool pattern, because constrained decoding makes it the whole string', () => {
  const schemas = [
    ...Object.values(TOOL_SPECS).map((spec) => spec?.input),
    ...[CANDIDATE_TOOL, COMPUTE_TOOL, SUGGEST_TOOL, COMPARE_TOOL, ...FIND_DATA_TOOLS].map(
      (tool) => tool.input,
    ),
  ];
  const patterns = patternsIn(schemas);
  expect(patterns.length).toBeGreaterThan(5);
  // An unanchored “\S” made DeepSeek send one-letter searches, SQL and chart titles.
  expect(patterns.filter((pattern) => !/^\^.*\$$/s.test(pattern))).toEqual([]);
});
