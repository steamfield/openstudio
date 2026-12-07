/** The configuration reference documents every `openstudio local` option, and nothing else. */
import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { LOCAL_OPTIONS } from '../src/main';

const REFERENCE = resolve(
  import.meta.dirname,
  '../../site/src/content/docs/configuration/reference.mdx',
);

/** Development-only options the reference leaves out on purpose. */
const UNDOCUMENTED = ['dev-proxy'];

test('the configuration reference lists exactly the options local mode accepts', async () => {
  const text = await readFile(REFERENCE, 'utf8');
  const options = text.slice(text.indexOf('## Options'), text.indexOf('## Environment variables'));
  const documented = [...options.matchAll(/^\| `--([a-z-]+)` \|/gm)].map((match) => match[1]);
  const accepted = Object.keys(LOCAL_OPTIONS).filter((name) => !UNDOCUMENTED.includes(name));
  expect(documented.toSorted()).toEqual(accepted.toSorted());
});
