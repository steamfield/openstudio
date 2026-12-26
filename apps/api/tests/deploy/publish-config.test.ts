/** The image workflow's tags, and the compose file and example settings that run the image. */
import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { parseLocalArgs, UsageError } from '../../src/cli/args';
import { unreadSettings } from '../../src/cli/environment';

const root = resolve(import.meta.dirname, '../../../..');

interface Step {
  id?: string;
  uses?: string;
  with?: Record<string, string>;
}

/** A GitHub Actions expression as it appears in the workflow file. */
const gha = (expression: string) => `\${{ ${expression} }}`;

async function workflow() {
  const text = await readFile(resolve(root, '.github/workflows/docker.yml'), 'utf8');
  return Bun.YAML.parse(text) as {
    on: Record<string, unknown>;
    jobs: Record<string, { if?: string; needs?: string; steps: Step[] }>;
  };
}

test('the image publishes from version tags and main to the repository owner on GHCR', async () => {
  const { on, jobs } = await workflow();
  expect(on).toEqual({ pull_request: null, push: { branches: ['main'], tags: ['v*'] } });
  expect(jobs.publish.if).toBe(
    "github.event_name == 'push' && (startsWith(github.ref, 'refs/tags/v') || github.ref == 'refs/heads/main')",
  );
  expect(jobs.publish.needs).toBe('test');
  const meta = jobs.publish.steps.find((step) => step.id === 'meta');
  expect(meta?.with).toEqual({
    images: `ghcr.io/${gha('github.repository')}`,
    tags: [
      'type=semver,pattern={{version}}',
      'type=semver,pattern={{major}}.{{minor}}',
      `type=raw,value=latest,enable=${gha("startsWith(github.ref, 'refs/tags/v') && !contains(github.ref_name, '-')")}`,
      'type=edge,branch=main',
      '',
    ].join('\n'),
  });
  const push = jobs.publish.steps.find((step) => step.uses?.startsWith('docker/build-push-action'));
  expect([push?.with?.tags, push?.with?.labels, push?.with?.platforms]).toEqual([
    gha('steps.meta.outputs.tags'),
    gha('steps.meta.outputs.labels'),
    'linux/amd64,linux/arm64',
  ]);
});

/** The compose file, with the parts these tests read. */
async function composeFile() {
  return Bun.YAML.parse(await readFile(resolve(root, 'deploy/compose.yaml'), 'utf8')) as {
    services: {
      openstudio: { image: string; env_file: string; environment: Record<string, string> };
    };
  };
}

test('the compose file pulls the published image by its minor version', async () => {
  const { version } = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
  const minor = version.split('.').slice(0, 2).join('.');
  expect((await composeFile()).services.openstudio.image).toBe(
    `ghcr.io/steamfield/openstudio:\${OPENSTUDIO_VERSION:-${minor}}`,
  );
});

test('every example setting is read by the server or by Compose, which hides its own from the server', async () => {
  const [example, { services }] = await Promise.all([exampleSettings(), composeFile()]);
  const everything = parseEnv(example.replace(/^#(?=OPENSTUDIO_)/gm, ''));
  const named = Object.fromEntries(Object.keys(everything).map((name) => [name, 'set']));
  const composeOnly = ['OPENSTUDIO_GID', 'OPENSTUDIO_PORT', 'OPENSTUDIO_UID', 'OPENSTUDIO_VERSION'];
  expect(unreadSettings(named)).toEqual(composeOnly);
  expect(services.openstudio.env_file).toBe('.env');
  expect(services.openstudio.environment).toEqual(
    Object.fromEntries(composeOnly.map((name) => [name, ''])),
  );
});

test('the example settings start a team server once a secret is filled in', async () => {
  const settings = parseEnv(await exampleSettings());
  const parse = (env: typeof settings) => parseLocalArgs(['local', '/data'], env);
  expect(() => parse(settings)).toThrow(UsageError);
  expect(parse({ ...settings, OPENSTUDIO_SECRET: 's'.repeat(64) })).toMatchObject({
    publicUrl: { origin: 'https://charts.example.org' },
    trustProxy: true,
    accounts: { secret: 's'.repeat(64) },
  });
});

/** The settings file people copy to `.env`. */
function exampleSettings(): Promise<string> {
  return readFile(resolve(root, 'deploy/.env.example'), 'utf8');
}

test('the Docker docs show the compose file exactly as the repository has it', async () => {
  const [compose, docs] = await Promise.all([
    readFile(resolve(root, 'deploy/compose.yaml'), 'utf8'),
    readFile(resolve(root, 'apps/site/src/content/docs/self-hosting/docker.mdx'), 'utf8'),
  ]);
  const shown = /```yaml\n([\s\S]*?)```/.exec(docs)?.[1];
  expect(shown).toBe(compose);
});
