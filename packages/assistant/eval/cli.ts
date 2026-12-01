/** Wires the evaluation command to Bun, fixture files and the real provider factory. */
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseModelCase } from '@openstudio/core/evaluation/model-case';
import { createModelClient } from '../src/providers';
import { runEvaluationCommand } from './command';

const evaluationRoot = fileURLToPath(new URL('../../core/src/evaluation/', import.meta.url));

process.exitCode = await runEvaluationCommand(process.argv.slice(2), {
  key: process.env.OPENSTUDIO_EVAL_KEY,
  createClient: createModelClient,
  cases: (pattern = path.join(evaluationRoot, 'model-cases/*.json')) =>
    globSync(pattern)
      .sort()
      .map((file) => parseModelCase(JSON.parse(readFileSync(file, 'utf8')))),
  load: (file) => readFileSync(path.join(evaluationRoot, 'fixtures', file), 'utf8'),
  write: (text) => console.log(text),
});
