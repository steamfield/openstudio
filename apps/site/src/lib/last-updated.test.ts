/**
 * The "Last updated" date, against real temporary git repositories: the
 * frontmatter date, the last commit that touched the file, no commits yet, a
 * shallow clone (which has no true history) and a folder outside git.
 * @vitest-environment node
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LastUpdatedError, lastUpdated } from './last-updated';

let sandbox = '';
beforeEach(() => {
  sandbox = mkdtempSync(path.join(tmpdir(), 'last-updated-'));
});
afterEach(() => {
  rmSync(sandbox, { recursive: true, force: true });
});

function git(cwd: string, args: string[], date?: string) {
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {
    cwd,
    stdio: 'pipe',
    env: { ...process.env, ...(date ? { GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } : {}) },
  });
}

/** A repo with `a.md` committed on 2025-03-04 and `b.md` on 2025-06-07. */
function repoWithTwoCommits(): string {
  const repo = path.join(sandbox, 'repo');
  mkdirSync(repo);
  git(repo, ['init', '--quiet', '--initial-branch=main']);
  writeFileSync(path.join(repo, 'a.md'), 'first\n');
  git(repo, ['add', 'a.md']);
  git(repo, ['commit', '--quiet', '-m', 'add a'], '2025-03-04T12:00:00Z');
  writeFileSync(path.join(repo, 'b.md'), 'second\n');
  git(repo, ['add', 'b.md']);
  git(repo, ['commit', '--quiet', '-m', 'add b'], '2025-06-07T12:00:00Z');
  return repo;
}

describe('lastUpdated', () => {
  it('shows the frontmatter date when the page sets one, without asking git', () => {
    expect(lastUpdated('anywhere.md', new Date('2026-12-01'), sandbox)).toBe('2026-12-01');
  });

  it('shows the date of the last commit that touched the file, not the newest commit', () => {
    const repo = repoWithTwoCommits();
    expect(lastUpdated('a.md', undefined, repo)).toBe('2025-03-04');
    expect(lastUpdated('b.md', undefined, repo)).toBe('2025-06-07');
  });

  it('prefers the frontmatter date over the commit date', () => {
    const repo = repoWithTwoCommits();
    expect(lastUpdated('a.md', new Date('2026-01-02'), repo)).toBe('2026-01-02');
  });

  it('gives no date for a file with no commits yet', () => {
    const repo = repoWithTwoCommits();
    writeFileSync(path.join(repo, 'draft.md'), 'new\n');
    expect(lastUpdated('draft.md', undefined, repo)).toBeUndefined();
  });

  it('gives no date in a shallow clone, where every file would show the clone date', () => {
    const repo = repoWithTwoCommits();
    const clone = path.join(sandbox, 'clone');
    execFileSync('git', ['clone', '--quiet', '--depth', '1', `file://${repo}`, clone], {
      stdio: 'pipe',
    });
    expect(lastUpdated('a.md', undefined, clone)).toBeUndefined();
    expect(lastUpdated('a.md', new Date('2026-01-02'), clone)).toBe('2026-01-02');
  });

  it('names the failing git command when the folder is not a git checkout', () => {
    expect(() => lastUpdated('a.md', undefined, sandbox)).toThrow(LastUpdatedError);
    expect(() => lastUpdated('a.md', undefined, sandbox)).toThrow(
      /^git rev-parse --is-shallow-repository failed in /,
    );
  });
});
