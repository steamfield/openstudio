/** Validates CLI arguments and runs model cases with disk and provider access supplied at the edge. */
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
}

/** I/O used by the evaluation command, including a runtime key that never enters the report. */
export interface EvaluationIO {
  key: string | undefined;
  createClient(provider: ProviderId, options: ClientOptions): Promise<ModelClient>;
  cases(pattern?: string): ModelEvaluationCase[];
  load(file: string): string;
  write(text: string): void;
}

function isProvider(value: string): value is ProviderId {
  return Object.hasOwn(PROVIDERS, value);
}

function isShape(value: string): value is ToolShape {
  return TOOL_SHAPES.some((shape) => shape === value);
}

function parseOptions(args: readonly string[]): Options {
  const values: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index];
    const value = args[index + 1];
    if (
      !['--provider', '--model', '--shape', '--cases'].includes(flag) ||
      !value ||
      value.startsWith('--') ||
      Object.hasOwn(values, flag)
    )
      throw new Error(
        'Use --provider <id> --model <id> --shape named|area|patch [--cases <glob>].',
      );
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
  return { provider, model, shape, cases: values['--cases'] };
}

async function evaluateCases(options: Options, io: EvaluationIO): Promise<CaseReport[]> {
  const evaluations = io.cases(options.cases);
  if (!evaluations.length) throw new Error('No model cases matched --cases.');
  const client = await io.createClient(options.provider, { key: io.key ?? '' });
  const cases: CaseReport[] = [];
  for (const evaluation of evaluations) {
    try {
      cases.push(
        await runModelCase(
          evaluation,
          Object.assign(client, { model: options.model }),
          options.shape,
          io.load,
        ),
      );
    } catch (cause) {
      cases.push(
        Object.defineProperty(
          {
            name: evaluation.name,
            pass: false,
            broken: false,
            firstChangeMs: null,
            costUsd: null,
            failures: ['Evaluation could not complete.'],
          },
          'cause',
          { value: cause },
        ),
      );
    }
  }
  return cases;
}

/**
 * Executes the evaluation command, returning its exit status and redacting the key at the output boundary.
 * @throws {Error} Propagates failures from the output writer itself.
 */
export async function runEvaluationCommand(
  args: readonly string[],
  io: EvaluationIO,
): Promise<number> {
  const write = (text: string) => io.write(io.key ? text.replaceAll(io.key, '[redacted]') : text);
  if (!io.key?.trim()) {
    write('Set OPENSTUDIO_EVAL_KEY to the provider key before running eval:assistant.');
    return 1;
  }
  try {
    const options = parseOptions(args);
    const cases = await evaluateCases(options, io);
    write(formatReport(cases));
    return cases.every((entry) => entry.pass) ? 0 : 1;
  } catch (cause) {
    write(cause instanceof Error ? cause.message : 'Evaluation could not complete.');
    return 1;
  }
}
