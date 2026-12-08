/**
 * The "Last updated" date of a docs page: its frontmatter `updated` date when
 * set, else the date of the last git commit that touched its source file. A
 * shallow clone (Cloudflare Workers CI may make one) has no real history, so
 * every file would show the build's date; there the date is left out.
 */
import { execFileSync } from 'node:child_process';
import { basename, dirname, resolve } from 'node:path';

/** Thrown when git cannot answer, such as a build outside any git checkout. */
export class LastUpdatedError extends Error {}

function git(cwd: string, args: readonly string[]): string {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (cause) {
    throw new LastUpdatedError(
      `git ${args.join(' ')} failed in ${cwd}. Build from a git checkout so "Last updated" can read history, or set \`updated\` in the page's frontmatter.`,
      { cause },
    );
  }
}

/**
 * The date to show under a docs page, as YYYY-MM-DD.
 *
 * @param file The page's source file, relative to `cwd` or absolute.
 * @param frontmatterUpdated The page's `updated` frontmatter date; it wins when set.
 * @param cwd Where relative `file` paths start; the process's working directory by default.
 * @returns undefined when the file has no commits yet, or the clone is shallow.
 * @throws {LastUpdatedError} When git fails.
 */
export function lastUpdated(
  file: string,
  frontmatterUpdated?: Date,
  cwd: string = process.cwd(),
): string | undefined {
  if (frontmatterUpdated) return frontmatterUpdated.toISOString().slice(0, 10);
  const absolute = resolve(cwd, file);
  const directory = dirname(absolute);
  if (git(directory, ['rev-parse', '--is-shallow-repository']).trim() === 'true') return undefined;
  const date = git(directory, ['log', '-1', '--format=%cs', '--', basename(absolute)]).trim();
  return date === '' ? undefined : date;
}
