/** Exercises the deploy verifier against independent tested and Pages dist trees. */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';

const entries = ['index.html', 'openrouter-callback.html', 'opendata-callback.html'];
const pages = 'https://example.github.io/openstudio';
const script = resolve(import.meta.dirname, '../../../..', 'scripts/verify-pages-build.sh');
const policy = (url: string) =>
  `<meta http-equiv="Content-Security-Policy" content="script-src ${url}/; worker-src ${url}/ blob:; object-src 'none'; base-uri 'self'; form-action 'none'">`;
const html = (url: string) => `<html>\n${policy(url)}\n<body>OpenStudio</body>\n</html>\n`;
function trees() {
  const root = mkdtempSync(join(tmpdir(), 'pages verifier '));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const tested = join(root, 'tested dist');
  const built = join(root, 'built dist');
  for (const [directory, url] of [
    [tested, 'http://127.0.0.1:6007'],
    [built, pages],
  ]) {
    mkdirSync(directory);
    for (const entry of entries) writeFileSync(join(directory, entry), html(url));
    writeFileSync(join(directory, 'app.js'), 'export const version = 1;\n');
  }
  return {
    tested,
    built,
    verify: () => spawnSync('bash', [script, tested, built, pages], { encoding: 'utf8' }),
  };
}
it('accepts CSP-only differences in all HTML entries', () => {
  const { verify } = trees();
  const result = verify();
  expect({ status: result.status, stdout: result.stdout, stderr: result.stderr }).toEqual({
    status: 0,
    stdout: entries.map(() => `${policy(pages)}\n`).join(''),
    stderr: '',
  });
});
it.each(['app.js', ...entries])('rejects a non-CSP difference in %s', (entry) => {
  const { built, verify } = trees();
  writeFileSync(
    join(built, entry),
    entry.endsWith('.html') ? html(pages).replace('OpenStudio', 'Changed') : 'changed',
  );
  expect(verify().status).toBe(1);
});
it.each(
  entries.flatMap((entry) => ['missing', 'worker', 'origin'].map((fault) => ({ entry, fault }))),
)('rejects a $fault Pages policy in $entry', ({ entry, fault }) => {
  const { built, verify } = trees();
  const content = html(pages);
  writeFileSync(
    join(built, entry),
    fault === 'missing'
      ? content.replace(`${policy(pages)}\n`, '')
      : fault === 'worker'
        ? content.replace(`worker-src ${pages}/ blob:; `, '')
        : html('https://wrong.example'),
  );
  expect(verify().status).toBe(1);
});
