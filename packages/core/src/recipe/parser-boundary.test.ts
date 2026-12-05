/** Recipe parsing depends on domain contracts rather than operation entry points. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('keeps operation imports out of recipe modules', () => {
  const root = new URL('.', import.meta.url);
  const imports = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    .flatMap((file) => {
      const source = readFileSync(new URL(file, root), 'utf8');
      return [...source.matchAll(/from\s+['"]([^'"]*operations\/[^'"]*)['"]/g)].map((match) => ({
        file: join('recipe', file),
        path: match[1],
      }));
    });
  expect(imports).toEqual([]);
});
