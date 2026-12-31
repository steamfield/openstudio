/** Probes the Biome plugin that checks .claude/rules/testing.md, with rejected and allowed lines for its rules. */
import { afterAll, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
// Inside e2e/, whose files get no other lint rule.
const folder = mkdtempSync(join(ROOT, 'e2e/.test-style-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** The lint messages for a file named `name` holding `source`. */
function messages(source: string, name = 'probe.spec.ts'): string[] {
  const file = join(folder, name);
  writeFileSync(file, source);
  const result = spawnSync(
    join(ROOT, 'node_modules/.bin/biome'),
    ['lint', '--reporter=json', file],
    { cwd: ROOT, encoding: 'utf8' },
  );
  if (!result.stdout) throw new Error(result.stderr);
  const report = JSON.parse(result.stdout) as {
    diagnostics: { category?: string; message: string }[];
  };
  return report.diagnostics
    .filter(({ category }) => category !== 'deserialize')
    .map(({ message }) => message);
}

const REPEATED =
  'This repeats a user action until it works, which hides a race. Wait for the condition that makes it work, then act once.';
const SLEEP =
  'Never sleep for a fixed time. Wait on the condition with expect.element or expect.poll.';
const SHORT = "Leave waits on the 5 s default. A shorter timeout fails on CI's small runners.";
const RETRY = "Don't retry a flaky test. Find the race and remove it.";
const FOCUS = "Don't commit a focused test. It stops the rest of the file from running.";
const SKIP = "Don't skip a test. Fix it, or remove it and list what still covers it.";
const CLOCK =
  'Releasing the clock mid-test drops every timer the app scheduled while it was held. Release it in cleanup, or call dropHeldAutosave() when the held save is the one to rule out.';

test.each([
  ['await expect.poll(async () => { await save.click(); return text(); }).toBe("Saved");', REPEATED],
  ['await vi.waitFor(() => studio.userEvent.keyboard("{Enter}"), { interval: 200 });', REPEATED],
  ['await new Promise((resolve) => setTimeout(resolve, 50));', SLEEP],
  ['await new Promise((done) => { setTimeout(done, 50); });', SLEEP],
  ['await new Promise((resolve) => setTimeout(() => resolve(), 50));', SLEEP],
  ['await sleep(50);', SLEEP],
  ['await save.click({ timeout: 4_999 });', SHORT],
  ['test("saves", { retry: 2 }, () => {});', RETRY],
  ['test.describe.configure({ retries: 2 });', RETRY],
  ['test.only("saves", () => {});', FOCUS],
  ['describe.only("saving", () => {});', FOCUS],
  ['test.skip("saves", () => {});', SKIP],
  ['test.fixme(`saves`, async () => {});', SKIP],
  ['test("saves", () => { hold(); vi.useRealTimers(); });', CLOCK],
])('rejects %s', (source, message) => {
  expect(messages(source)).toEqual([message]);
});

test('allows what each rule is not about', () => {
  expect(
    messages(`
      await expect.poll(() => status.textContent).toBe('Saved');
      await save.click({ timeout: 5_000 });
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await new Promise((resolve, reject) => { onReady(resolve); setTimeout(reject, 10_000); });
      expect({ retry: '60' }).toEqual(headers);
      expect(pipeline.only('pageview')).toEqual([]);
      test.skip(info.project.name !== 'desktop', 'the same on the phone');
      afterEach(() => vi.useRealTimers());
      test('holds', () => {
        onTestFinished(() => { vi.useRealTimers(); });
        try { advance(); } finally { vi.useRealTimers(); }
      });
    `),
  ).toEqual([]);
});

test('checks test files only', () => {
  const source = 'await sleep(50);';
  expect([messages(source, 'probe.test.tsx'), messages(source, 'support.ts')]).toEqual([
    [SLEEP],
    [],
  ]);
});
