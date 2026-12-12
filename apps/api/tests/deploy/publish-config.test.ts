/** Where the image workflow publishes and under which tags, and the image the compose file pulls. */
import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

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

test('the compose file pulls the published image by its minor version', async () => {
  const compose = Bun.YAML.parse(await readFile(resolve(root, 'deploy/compose.yaml'), 'utf8')) as {
    services: Record<string, { image: string }>;
  };
  expect(compose.services.openstudio.image).toBe(
    `ghcr.io/steamfield/openstudio:\${OPENSTUDIO_VERSION:-0.1}`,
  );
});

test('the Docker docs show the compose file exactly as the repository has it', async () => {
  const [compose, docs] = await Promise.all([
    readFile(resolve(root, 'deploy/compose.yaml'), 'utf8'),
    readFile(resolve(root, 'apps/site/src/content/docs/self-hosting/docker.mdx'), 'utf8'),
  ]);
  const shown = /```yaml\n([\s\S]*?)```/.exec(docs)?.[1];
  expect(shown).toBe(compose);
});
