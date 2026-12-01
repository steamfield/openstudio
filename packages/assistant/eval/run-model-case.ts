/** Runs one model evaluation against a headless project through the real reply loop. */
import {
  compileChart,
  compileGeoMap,
  compileTable,
  validateSpec,
} from '@opendata-ai/openchart-engine';
import { buildAssistantContext, renderContext } from '@openstudio/core/assistant/context';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { parseRef } from '@openstudio/core/chart-ref';
import { checkModelCase, type ModelEvaluationCase } from '@openstudio/core/evaluation/model-case';
import { applyOperations } from '@openstudio/core/operations/apply';
import { type OperationCall, OperationInputError } from '@openstudio/core/operations/types';
import { parseProject, type StudioProject } from '@openstudio/core/project';
import {
  type ApplyOutcome,
  type ReplyEnding,
  type ReplyEvent,
  runReply,
  SYSTEM_PROMPT,
} from '../src/loop';
import type { ModelClient } from '../src/model-client';
import { PROVIDERS } from '../src/providers';
import { PATCH_TOOL, patchSpec } from './patch-spec';
import { shapeClient, type ToolShape } from './tool-shapes';

/** A model client with an optional explicit evaluation model; otherwise uses its first tested model. */
export interface EvaluationClient extends ModelClient {
  model?: string;
}

/** One case's observable project, verdict, failures and provider-reported cost. */
export interface ModelCaseResult {
  name: string;
  pass: boolean;
  broken: boolean;
  /** Milliseconds from starting the reply to the first applied change, or null for no changes. */
  firstChangeMs: number | null;
  /** Total dollars when every streamed usage event supplies cost, otherwise null. */
  costUsd: number | null;
  failures: string[];
  project: StudioProject;
}

function brokenChart(project: StudioProject): Error | null {
  try {
    const spec = structuredClone(project.spec);
    const validation = validateSpec(spec);
    if (!validation.valid)
      return new Error(validation.errors.map((error) => error.message).join('\n'));
    const options = { width: 800, height: 600, onWarn: () => undefined };
    if ('type' in spec && spec.type === 'table') compileTable(spec, options);
    else if ('type' in spec && spec.type === 'map') compileGeoMap(spec, options);
    else compileChart(spec, options);
    return null;
  } catch (cause) {
    return new Error('OpenChart could not compile the final spec.', { cause });
  }
}

function endingFailure(ending: ReplyEnding): string | undefined {
  switch (ending.kind) {
    case 'done':
      return undefined;
    case 'failed':
      return `${ending.operation}: ${ending.message}`;
    case 'providerError':
      return `${ending.error.provider} ${ending.error.kind}: ${ending.error.message}`;
    case 'limit':
      return `Reply reached the ${ending.which} limit.`;
    case 'refused':
      return 'The model refused the request.';
    case 'stopped':
      return 'The reply stopped before completion.';
  }
}

function applyPatch(
  project: StudioProject,
  input: unknown,
): { project: StudioProject; outcome: ApplyOutcome } {
  try {
    return { project: patchSpec(project, input), outcome: { ok: true, label: 'Patch spec' } };
  } catch (cause) {
    if (cause instanceof OperationInputError)
      return { project, outcome: { ok: false, message: cause.message } };
    throw cause;
  }
}

function operationRunner(before: StudioProject, shape: ToolShape) {
  let project = before;
  let id = 0;
  const context = { newId: () => `id-${++id}`, now: () => 0 };
  return {
    project: () => project,
    apply(call: OperationCall): ApplyOutcome {
      if (shape === 'patch') {
        const patched = applyPatch(project, call.input);
        project = patched.project;
        return patched.outcome;
      }
      const applied = applyOperations(project, [call], context);
      if (!applied.ok) {
        if (applied.reason === 'unexpected')
          throw new Error(applied.message, { cause: applied.cause });
        return { ok: false, message: applied.message };
      }
      project = applied.project;
      return {
        ok: true,
        label: applied.label,
        ...(applied.notice === undefined ? {} : { notice: applied.notice }),
      };
    },
  };
}

function replyMetrics() {
  const started = performance.now();
  let firstChangeMs: number | null = null;
  let costUsd = 0;
  let usageSeen = false;
  let costKnown = true;
  return {
    onEvent(event: ReplyEvent) {
      if (event.type === 'change') firstChangeMs ??= performance.now() - started;
      if (event.type === 'usage') {
        usageSeen = true;
        costKnown &&= event.costUsd !== undefined;
        costUsd += event.costUsd ?? 0;
      }
    },
    values: () => ({ firstChangeMs, costUsd: usageSeen && costKnown ? costUsd : null }),
  };
}

function caseRequest(evaluation: ModelEvaluationCase, project: StudioProject): string {
  const context = buildAssistantContext(project, {
    sendRows: true,
    ...(evaluation.selected === undefined ? {} : { selected: parseRef(evaluation.selected) }),
  });
  return `${evaluation.request}\n\n${renderContext(context)}`;
}

/**
 * Runs a case with deterministic operation ids and time, then checks its expectation and compile.
 * Rows are enabled for this offline evaluation. A client may bind `model` for the CLI's selection.
 * @throws {Error} When fixtures cannot load or parse, a selection is invalid, or an unexpected loop failure occurs.
 */
export async function runModelCase(
  evaluation: ModelEvaluationCase,
  client: EvaluationClient,
  shape: ToolShape,
  load: (file: string) => string,
): Promise<ModelCaseResult> {
  const before = parseProject(load(evaluation.project));
  const runner = operationRunner(before, shape);
  const tools = shape === 'patch' ? [PATCH_TOOL] : assistantTools();
  const metrics = replyMetrics();
  const reply = await runReply({
    client: shapeClient(
      client,
      tools,
      shape,
      client.model ?? PROVIDERS[client.provider].testedModels[0] ?? '',
    ),
    model: client.model ?? '',
    system: SYSTEM_PROMPT,
    messages: [],
    request: caseRequest(evaluation, before),
    tools,
    ...runner,
    sendRows: true,
    signal: new AbortController().signal,
    onEvent: metrics.onEvent,
  });
  return caseVerdict(evaluation, before, runner.project(), reply.ending, load, metrics.values());
}

function caseVerdict(
  evaluation: ModelEvaluationCase,
  before: StudioProject,
  project: StudioProject,
  ending: ReplyEnding,
  load: (file: string) => string,
  metrics: Pick<ModelCaseResult, 'firstChangeMs' | 'costUsd'>,
): ModelCaseResult {
  const expectation = checkModelCase(project, before, evaluation.expect, load, evaluation.name);
  const failure = endingFailure(ending);
  const broken = brokenChart(project);
  const failures = [
    ...(failure ? [failure] : []),
    ...(expectation.pass
      ? []
      : [
          'message' in expectation
            ? expectation.message
            : `${expectation.pointer}: expected ${JSON.stringify(expectation.expected)}, got ${JSON.stringify(expectation.actual)}`,
        ]),
    ...(broken ? [broken.message] : []),
  ];
  const verdict = {
    name: evaluation.name,
    pass: failures.length === 0,
    broken: broken !== null,
    ...metrics,
    failures,
    project,
  };
  return broken ? Object.defineProperty(verdict, 'cause', { value: broken }) : verdict;
}
