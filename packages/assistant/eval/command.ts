/** Validates CLI arguments and runs model cases with disk and provider access supplied at the edge. */
import { messageOf } from '@openstudio/core/errors';
import type { ModelEvaluationCase } from '@openstudio/core/evaluation/model-case';
import type { ClientOptions, ModelClient, ProviderId } from '../src/model-client';
import { PROVIDERS } from '../src/providers';
import { type CaseReport, formatReport } from './report';
import { runModelCase } from './run-model-case';
import { TOOL_SHAPES, type ToolShape } from './tool-shapes';

interface Options {
  provider: ProviderId;
  model: string;
  shape: ToolShape;
  cases?: string;
  baseUrl?: string;
}

/** I/O used by the evaluation command, including a runtime key that never enters the report. */
export interface EvaluationIO {
  key: string | undefined;
  createClient(provider: ProviderId, options: ClientOptions): Promise<ModelClient>;
  cases(pattern?: string): ModelEvaluationCase[];
  load(file: string): string;
  write(text: string): void;
  error(text: string): void;
}

const USAGE =
  'Use --provider <id> --model <id> --shape named|area|patch [--base-url <url>] [--cases <glob> relative to model-cases/].';

function isProvider(value: string): value is ProviderId {
  return Object.hasOwn(PROVIDERS, value);
}

function isShape(value: string): value is ToolShape {
  return TOOL_SHAPES.some((shape) => shape === value);
}

function parseOptions(args: readonly string[]): Options {
  const values: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index],
      value = args[index + 1];
    if (
      !['--provider', '--model', '--shape', '--cases', '--base-url'].includes(flag) ||
      !value ||
      value.startsWith('--') ||
      Object.hasOwn(values, flag)
    )
      throw new Error(USAGE);
    values[flag] = value;
  }
  const provider = values['--provider'];
  if (!isProvider(provider))
    throw new Error(
      `Unknown provider "${provider ?? ''}". Choices: ${Object.keys(PROVIDERS).join(', ')}.`,
    );
  const shape = values['--shape'];
  if (!isShape(shape))
    throw new Error(`Unknown shape "${shape ?? ''}". Choices: ${TOOL_SHAPES.join(', ')}.`);
  const model = values['--model'];
  if (!model?.trim()) throw new Error('Set --model <id> to the model to evaluate.');
  const baseUrl = values['--base-url'];
  if (baseUrl !== undefined && provider !== 'custom')
    throw new Error('--base-url is only supported with --provider custom.');
  return { provider, model, shape, cases: values['--cases'], baseUrl };
}

async function evaluateCases(options: Options, io: EvaluationIO): Promise<CaseReport[]> {
  const evaluations = io.cases(options.cases);
  if (!evaluations.length)
    throw new Error(
      options.cases === undefined ? 'No model cases matched.' : 'No model cases matched --cases.',
    );
  if (options.provider === 'custom' && !options.baseUrl?.trim())
    throw new Error('A custom endpoint needs --base-url <url>.');
  const client = await io.createClient(options.provider, {
    key: io.key ?? '',
    ...(options.baseUrl === undefined ? {} : { baseUrl: options.baseUrl }),
  });
  const cases: CaseReport[] = [];
  for (const evaluation of evaluations)
    cases.push(
      await runModelCase(evaluation, { client, model: options.model }, options.shape, io.load),
    );
  return cases;
}

/**
 * Executes the evaluation command, redacting its key from stdout reports and stderr diagnostics.
 * @throws {Error} Propagates failures from the output writers themselves.
 */
export async function runEvaluationCommand(
  args: readonly string[],
  io: EvaluationIO,
): Promise<number> {
  const redact = (text: string) => (io.key ? text.replaceAll(io.key, '[redacted]') : text);
  if (!io.key?.trim()) {
    io.error(redact('Set OPENSTUDIO_EVAL_KEY to the provider key before running eval:assistant.'));
    return 1;
  }
  let cases: CaseReport[];
  try {
    cases = await evaluateCases(parseOptions(args), io);
  } catch (cause) {
    io.error(redact(messageOf(cause)));
    return 1;
  }
  io.write(redact(formatReport(cases)));
  return cases.every((entry) => entry.pass) ? 0 : 1;
}
