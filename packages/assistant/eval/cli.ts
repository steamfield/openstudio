/** Wires the evaluation command to Bun, fixture files and the real provider factory. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createModelClient } from '../src/providers';
import { loadModelCases } from './case-files';
import { runEvaluationCommand } from './command';

const evaluationRoot = fileURLToPath(new URL('../../core/src/evaluation/', import.meta.url));

process.exitCode = await runEvaluationCommand(process.argv.slice(2), {
  key: process.env.OPENSTUDIO_EVAL_KEY,
  createClient: createModelClient,
  cases: loadModelCases,
  load: (file) => readFileSync(path.join(evaluationRoot, 'fixtures', file), 'utf8'),
  write: (text) => console.log(text),
  error: (text) => console.error(text),
});
