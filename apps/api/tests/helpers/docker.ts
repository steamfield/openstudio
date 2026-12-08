/** Builds the image once per test file and runs containers that the file's cleanup removes. */
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { processHarness } from './process';

export const root = resolve(import.meta.dirname, '../../../..');

/** Docker commands, a built image and container cleanup for one test file. */
export function dockerHarness(harness: ReturnType<typeof processHarness>) {
  const platform =
    process.env.OPENSTUDIO_DOCKER_PLATFORM ??
    `linux/${process.arch === 'arm64' ? 'arm64' : 'amd64'}`;
  const containers: string[] = [];

  /**
   * Runs one docker command from the repository root.
   * @throws {Error} When docker exits non-zero, with its output.
   */
  async function docker(...args: string[]): Promise<string> {
    const result = await harness.command(['docker', ...args], root);
    if (result.status !== 0)
      throw new Error(
        `docker ${args[0]} failed (${result.status}): ${result.stderr}\n${result.stdout}`,
      );
    return result.stdout;
  }

  /**
   * Builds the repository's image for the test platform under the given tag.
   * @throws {Error} When Docker is unreachable, the Bun pin is missing or the build fails.
   */
  async function build(tag: string): Promise<void> {
    const available = await harness.command(['docker', 'info'], root);
    if (available.status !== 0)
      throw new Error(
        `Docker is not reachable. Run ensure-docker before test:docker.\n${available.stderr}`,
      );
    const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
    const version = /^bun@(\d+\.\d+\.\d+)$/.exec(manifest.packageManager)?.[1];
    if (!version) throw new Error('package.json packageManager must pin bun@<version>.');
    await docker(
      'build',
      '--platform',
      platform,
      '--build-arg',
      `BUN_VERSION=${version}`,
      '-t',
      tag,
      '.',
    );
  }

  /**
   * Waits until the container's health check passes.
   * @throws {Error} When it stops running or isn't healthy within a minute, with its logs.
   */
  async function healthy(container: string): Promise<void> {
    const deadline = Date.now() + 60_000;
    let state = '';
    while (Date.now() < deadline) {
      state = (
        await docker('inspect', '--format', '{{.State.Status}} {{.State.Health.Status}}', container)
      ).trim();
      if (state === 'running healthy') return;
      if (!state.startsWith('running ')) break;
      await delay(200);
    }
    const logs = await harness.command(['docker', 'logs', container], root);
    throw new Error(`Container ${container} is ${state}: ${logs.stdout}${logs.stderr}`);
  }

  /** Removes every container this harness named. */
  async function cleanup(): Promise<void> {
    const failures: unknown[] = [];
    for (const name of containers.splice(0)) {
      try {
        await docker('rm', '-fv', name);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw new AggregateError(failures, 'Docker cleanup failed.');
  }

  return {
    platform,
    docker,
    build,
    healthy,
    cleanup,
    track: (name: string) => containers.push(name),
  };
}
