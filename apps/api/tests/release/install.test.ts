/**
 * Exercises the installer against local release assets. The stub keeps release installation tests
 * offline.
 */

import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { processHarness } from '../helpers/process';
import { type StubReleases, startStubReleases } from './helpers/releases';

const harness = processHarness();

// install.sh against a local release stub: no network, no GitHub.
const script = resolve(import.meta.dirname, '../../../../install.sh');
const name = 'openstudio';
const prefix = 'OPENSTUDIO';
const os = process.platform === 'darwin' ? 'darwin' : 'linux';

const binary = (version: string) => `#!/bin/sh\necho ${version}\n`;
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** A release carrying a fake binary for both CPUs (Rosetta can make install.sh pick arm64). */
function release(tag: string, options: { corrupt?: boolean; sums?: boolean } = {}) {
  const assets: Record<string, string> = {};
  const sums: string[] = [];
  for (const arch of ['x64', 'arm64']) {
    const asset = `${name}-${os}-${arch}`;
    assets[asset] = binary(tag);
    sums.push(`${sha256(options.corrupt ? 'other bytes' : binary(tag))}  ${asset}`);
  }
  if (options.sums !== false) assets.SHA256SUMS = `${sums.join('\n')}\n`;
  return { tag, assets };
}

let home: string;
let stub: StubReleases;
let installDir: string;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'install-sh-'));
  installDir = join(home, 'inst dir $x');
  stub = await startStubReleases([release('v0.2.0'), release('v0.1.0')]);
});

afterEach(async () => {
  await harness.cleanup();
  await stub.close();
  await rm(home, { recursive: true, force: true });
});

/** Runs install.sh with an environment built from scratch; resolves with its status. */
function install(env: Record<string, string> = {}, path = process.env.PATH ?? '') {
  return harness.command(['bash', script], home, {
    PATH: path,
    HOME: home,
    TMPDIR: home,
    SHELL: '/bin/sh',
    [`${prefix}_RELEASES_URL`]: stub.url,
    [`${prefix}_INSTALL_DIR`]: installDir,
    ...env,
  });
}

const installed = () => readFile(join(installDir, name), 'utf8');
const installedOutput = (dir: string) => ({
  status: 0,
  stdout: `Installed openstudio to ${dir}/openstudio\n${
    /[$`"'\\]/.test(dir)
      ? `Add ${dir} to your PATH.\n`
      : `Add ${dir} to your PATH, e.g.: echo 'export PATH="${dir}:$PATH"' >> ~/.profile\n`
  }`,
  stderr: '',
});

describe('install.sh', () => {
  it('names a confirmed releases repository', async () => {
    expect(await readFile(script, 'utf8')).toContain('default_repo="tryopendata/openstudio"');
    expect(await readFile(script, 'utf8')).not.toContain('stacks:fill');
  });

  it('installs the latest release into a directory with spaces and $', async () => {
    const result = await install();
    expect(result).toEqual(installedOutput(installDir));
    expect({
      body: await installed(),
      mode: (await stat(join(installDir, name))).mode & 0o777,
    }).toEqual({
      body: binary('v0.2.0'),
      mode: 0o755,
    });
    expect(stub.requests).toContain(`/releases/latest/download/SHA256SUMS`);
  });

  it("defaults to the user's .local/bin", async () => {
    const result = await install({ OPENSTUDIO_INSTALL_DIR: '' });
    expect(result).toEqual(installedOutput(join(home, '.local/bin')));
    expect(await readFile(join(home, '.local/bin/openstudio'), 'utf8')).toBe(binary('v0.2.0'));
  });

  it('installs the tag named by _VERSION', async () => {
    const result = await install({ [`${prefix}_VERSION`]: 'v0.1.0' });
    expect(result).toEqual(installedOutput(installDir));
    expect(await installed()).toBe(binary('v0.1.0'));
  });

  it('adds v to a pinned version without a prefix', async () => {
    const result = await install({ OPENSTUDIO_VERSION: '0.2.0' });
    expect(result).toEqual(installedOutput(installDir));
    expect(await installed()).toBe(binary('v0.2.0'));
    expect(stub.requests).toEqual([
      expect.stringMatching(
        /^\/releases\/download\/v0\.2\.0\/openstudio-(darwin|linux)-(x64|arm64)$/,
      ),
      '/releases/download/v0.2.0/SHA256SUMS',
    ]);
  });

  it.each([
    '$',
    '`',
    '"',
    "'",
    '\\',
  ])('prints no shell command for an install directory containing %s', async (character) => {
    installDir = join(home, `inst dir ${character} literal`);
    const result = await install();
    expect(result).toEqual({
      status: 0,
      stdout: `Installed openstudio to ${installDir}/openstudio\nAdd ${installDir} to your PATH.\n`,
      stderr: '',
    });
    expect(await installed()).toBe(binary('v0.2.0'));
  });

  it('keeps the installed binary on a checksum mismatch', async () => {
    expect(await install({ [`${prefix}_VERSION`]: 'v0.1.0' })).toEqual(installedOutput(installDir));
    stub.releases = [release('v0.3.0', { corrupt: true })];
    const result = await install();
    expect(result).toEqual({
      status: 1,
      stdout: '',
      stderr: expect.stringMatching(
        new RegExp(
          `^install.sh: checksum mismatch for openstudio-${os}-(?:x64|arm64) \\(expected ${sha256('other bytes')}, got ${sha256(binary('v0.3.0'))}\\); nothing installed\n$`,
        ),
      ),
    });
    expect(await installed()).toBe(binary('v0.1.0'));
  });

  it('fails without installing when the binary or SHA256SUMS is missing', async () => {
    stub.releases = [{ tag: 'v0.3.0', assets: {} }];
    const noBinary = await install();
    expect({ status: noBinary.status, stdout: noBinary.stdout }).toEqual({ status: 1, stdout: '' });
    expect(noBinary.stderr.trimEnd().split('\n')).toEqual([
      expect.stringMatching(/^curl: \(22\) .*404$/),
      expect.stringMatching(
        new RegExp(
          `^install.sh: couldn't download ${stub.url}/latest/download/openstudio-${os}-(?:x64|arm64)$`,
        ),
      ),
    ]);
    stub.releases = [release('v0.3.0', { sums: false })];
    const noSums = await install();
    expect({ status: noSums.status, stdout: noSums.stdout }).toEqual({ status: 1, stdout: '' });
    expect(noSums.stderr.trimEnd().split('\n')).toEqual([
      expect.stringMatching(/^curl: \(22\) .*404$/),
      `install.sh: couldn't download ${stub.url}/latest/download/SHA256SUMS`,
    ]);
    await expect(installed()).rejects.toThrow();
  });

  it('refuses an unsupported OS', async () => {
    const bin = join(home, 'fake-bin');
    await mkdir(bin);
    await writeFile(join(bin, 'uname'), '#!/bin/sh\necho Plan9\n');
    await chmod(join(bin, 'uname'), 0o755);
    const result = await install({}, `${bin}:${process.env.PATH ?? ''}`);
    expect(result).toEqual({
      status: 1,
      stdout: '',
      stderr: 'install.sh: no openstudio build for Plan9; build from source (see README)\n',
    });
  });

  it('asks for an owner when the default repository has none', async () => {
    const result = await install({
      [`${prefix}_RELEASES_URL`]: '',
      [`${prefix}_RELEASES_REPO`]: `/${name}`,
    });
    expect(result).toEqual({
      status: 1,
      stdout: '',
      stderr:
        "install.sh: no GitHub owner in '/openstudio'; set OPENSTUDIO_RELEASES_REPO=owner/repo\n",
    });
  });
});
