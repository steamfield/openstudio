/** The Kubernetes manifest: what the server makes of its settings, and the pod they run in. */
import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { posix, resolve } from 'node:path';
import { parseLocalArgs, UsageError } from '../../src/cli/args';
import { unreadSettings, withSecretFiles } from '../../src/cli/environment';

const root = resolve(import.meta.dirname, '../../../..');

/** How long a starting server watches a lock left by a pod that was killed. */
const LOCK_WAIT_SECONDS = 20;
/** When a stopping server gives up on a clean close and exits. */
const SHUTDOWN_SECONDS = 5;

interface Probe {
  httpGet: { path: string; port: string };
  periodSeconds: number;
  failureThreshold?: number;
}

interface Container {
  image: string;
  args?: string[];
  command?: string[];
  ports: unknown;
  envFrom: { configMapRef: { name: string } }[];
  securityContext: unknown;
  startupProbe: Probe;
  readinessProbe: Probe;
  livenessProbe: Probe;
  volumeMounts: { name: string; mountPath: string }[];
}

interface Manifest {
  ConfigMap: { metadata: { name: string }; data: Record<string, string> };
  Secret: { metadata: { name: string }; stringData: Record<string, string> };
  PersistentVolumeClaim: { metadata: { name: string }; spec: { accessModes: string[] } };
  Deployment: {
    spec: {
      replicas: number;
      strategy: unknown;
      selector: { matchLabels: Record<string, string> };
      template: {
        metadata: { labels: Record<string, string> };
        spec: {
          enableServiceLinks: boolean;
          automountServiceAccountToken: boolean;
          terminationGracePeriodSeconds: number;
          securityContext: Record<string, unknown>;
          containers: Container[];
          volumes: { name: string; secret?: { secretName: string } }[];
        };
      };
    };
  };
  Service: { metadata: { name: string }; spec: { selector: unknown; ports: unknown } };
  Ingress: { spec: { rules: { http: { paths: { backend: unknown }[] } }[] } };
}

/** Values for the manifest's empty settings and secret keys, as an operator would fill them in. */
const REQUIRED = {
  OPENSTUDIO_PUBLIC_URL: 'https://charts.example.org',
  'session-secret': 's'.repeat(64),
};
const OPTIONAL = {
  OPENSTUDIO_ADMIN_EMAIL: 'dana@example.org',
  OPENSTUDIO_WORKSPACE: 'Example News',
  'admin-password': 'a long first password',
  OPENSTUDIO_OIDC_ISSUER: 'https://login.example.org',
  OPENSTUDIO_OIDC_CLIENT_ID: 'openstudio',
  'oidc-client-secret': 'client-secret',
  OPENSTUDIO_SMTP_HOST: 'smtp.example.org',
  OPENSTUDIO_SMTP_FROM: 'charts@example.org',
  OPENSTUDIO_SMTP_USER: 'mailer',
  'smtp-password': 'mail-password',
  OPENSTUDIO_PUBLISH_URL: 'https://cdn.example.org/',
  OPENSTUDIO_S3_BUCKET: 'example-charts',
  OPENSTUDIO_S3_ENDPOINT: 'https://objects.example.org',
  's3-access-key-id': 'key-id',
  's3-secret-access-key': 'key-secret',
};

/** Loads the manifest by kind, with its optional lines still commented out or all switched on. */
async function manifest({ optional = false } = {}): Promise<Manifest> {
  const text = await readFile(resolve(root, 'deploy/kubernetes/openstudio.yaml'), 'utf8');
  // Commented-out settings have no space after the #. Explanations do.
  const chosen = optional ? text.replace(/^( *)#(?=[A-Za-z])/gm, '$1') : text;
  const documents = Bun.YAML.parse(chosen) as { kind: string }[];
  return Object.fromEntries(documents.map((document) => [document.kind, document])) as never;
}

/** Fills in values wherever the ConfigMap or Secret has that key. */
function fill({ ConfigMap, Secret }: Manifest, values: Record<string, string>): void {
  for (const settings of [ConfigMap.data, Secret.stringData])
    for (const name of Object.keys(settings))
      if (values[name] !== undefined) settings[name] = values[name];
}

function podOf({ Deployment }: Manifest) {
  const { spec } = Deployment.spec.template;
  return { spec, container: spec.containers[0] };
}

/** The environment the pod's server starts with, its secrets read from the mounted files. */
function serverEnvironment(applied: Manifest) {
  const { spec, container } = podOf(applied);
  expect(container.envFrom).toEqual([{ configMapRef: { name: applied.ConfigMap.metadata.name } }]);
  const volume = spec.volumes.find(
    ({ secret }) => secret?.secretName === applied.Secret.metadata.name,
  );
  const mount = container.volumeMounts.find(({ name }) => name === volume?.name);
  // The image sets OPENSTUDIO_DOCKER.
  return withSecretFiles({ OPENSTUDIO_DOCKER: '1', ...applied.ConfigMap.data }, (path) => {
    const text = applied.Secret.stringData[posix.basename(path)];
    if (posix.dirname(path) !== mount?.mountPath || text === undefined)
      throw new Error(`${path} is not mounted`);
    return text;
  });
}

/** Parses the settings with the command the image runs, which the manifest leaves alone. */
function start(applied: Manifest) {
  const { container } = podOf(applied);
  expect([container.command, container.args]).toEqual([undefined, undefined]);
  return parseLocalArgs(
    ['local', '/data', '--host', '0.0.0.0', '--no-open'],
    serverEnvironment(applied),
  );
}

test('the unedited manifest is refused, naming one empty setting after the other', async () => {
  const applied = await manifest();
  expect(() => start(applied)).toThrow(
    new UsageError('OPENSTUDIO_SECRET_FILE at /etc/openstudio/secrets/session-secret is empty.'),
  );
  fill(applied, { 'session-secret': REQUIRED['session-secret'] });
  expect(() => start(applied)).toThrow(
    new UsageError('Accounts mode needs --public-url (OPENSTUDIO_PUBLIC_URL).'),
  );
});

test('with the two empty values filled in, it starts a team server behind a proxy', async () => {
  const applied = await manifest();
  fill(applied, REQUIRED);
  expect(unreadSettings(serverEnvironment(applied))).toEqual([]);
  expect(start(applied)).toMatchObject({
    folder: '/data',
    publicUrl: { origin: 'https://charts.example.org' },
    trustProxy: true,
    accounts: { secret: REQUIRED['session-secret'] },
  });
});

test('every optional setting is one the server reads, and all of them work together', async () => {
  const applied = await manifest({ optional: true });
  fill(applied, { ...REQUIRED, ...OPTIONAL });
  expect(unreadSettings(serverEnvironment(applied))).toEqual([]);
  expect(start(applied).accounts).toMatchObject({
    firstAdmin: {
      email: 'dana@example.org',
      workspace: 'Example News',
      password: OPTIONAL['admin-password'],
    },
    oidc: {
      issuer: 'https://login.example.org',
      clientId: 'openstudio',
      clientSecret: OPTIONAL['oidc-client-secret'],
    },
    smtp: {
      host: 'smtp.example.org',
      port: 587,
      from: 'charts@example.org',
      auth: { user: 'mailer', pass: OPTIONAL['smtp-password'] },
    },
    publishing: {
      bucket: {
        endpoint: 'https://objects.example.org',
        region: 'us-east-1',
        bucket: 'example-charts',
        prefix: 'charts',
        base: 'https://cdn.example.org/',
        credentials: { accessKeyId: 'key-id', secretAccessKey: 'key-secret' },
      },
    },
    backupSchedule: { hours: 24, keep: 7 },
  });
});

test("the pod's AWS role replaces the endpoint and the two key files", async () => {
  const applied = await manifest({ optional: true });
  fill(applied, { ...REQUIRED, ...OPTIONAL, OPENSTUDIO_S3_AUTH: 'aws' });
  const { data } = applied.ConfigMap;
  delete data.OPENSTUDIO_S3_ENDPOINT;
  delete data.OPENSTUDIO_S3_ACCESS_KEY_ID_FILE;
  delete data.OPENSTUDIO_S3_SECRET_ACCESS_KEY_FILE;
  expect(start(applied).accounts?.publishing?.bucket).toMatchObject({
    endpoint: 'https://s3.us-east-1.amazonaws.com',
    credentials: 'aws',
  });
});

test('the only empty value the server accepts is the optional list of domains', async () => {
  const { ConfigMap, Secret } = await manifest({ optional: true });
  const empty = Object.entries({ ...ConfigMap.data, ...Secret.stringData })
    .filter(([, value]) => value === '')
    .map(([name]) => name);
  expect(empty.toSorted()).toEqual(
    [...Object.keys({ ...REQUIRED, ...OPTIONAL }), 'OPENSTUDIO_OIDC_ALLOWED_DOMAINS'].toSorted(),
  );
  // Real values never belong in this file, so every secret key ships empty.
  expect(Object.values(Secret.stringData).every((value) => value === '')).toBe(true);
});

test.each(Object.keys({ ...REQUIRED, ...OPTIONAL }))(
  'the server refuses to start while %s is empty',
  async (name) => {
    const applied = await manifest({ optional: true });
    fill(applied, { ...REQUIRED, ...OPTIONAL, [name]: '' });
    expect(() => start(applied)).toThrow(UsageError);
  },
);

test('one pod runs at a time, on a volume only one node can mount', async () => {
  const applied = await manifest();
  const { replicas, strategy } = applied.Deployment.spec;
  expect({ replicas, strategy }).toEqual({ replicas: 1, strategy: { type: 'Recreate' } });
  expect(applied.PersistentVolumeClaim.spec.accessModes).toEqual(['ReadWriteOnce']);
  const { spec, container } = podOf(applied);
  expect(spec.volumes).toMatchObject([
    {
      name: 'data',
      persistentVolumeClaim: { claimName: applied.PersistentVolumeClaim.metadata.name },
    },
    { name: 'secrets', secret: { secretName: 'openstudio' } },
    { name: 'tmp', emptyDir: {} },
  ]);
  expect(container.volumeMounts).toEqual([
    { name: 'data', mountPath: '/data' },
    { name: 'secrets', mountPath: '/etc/openstudio/secrets', readOnly: true },
    { name: 'tmp', mountPath: '/tmp' },
  ] as never);
});

test("the pod runs as the image's user, which owns the volume, with nothing else granted", async () => {
  const { spec, container } = podOf(await manifest());
  expect(spec.enableServiceLinks).toBe(false);
  expect(spec.automountServiceAccountToken).toBe(false);
  expect(spec.securityContext).toEqual({
    runAsNonRoot: true,
    runAsUser: 1000,
    runAsGroup: 1000,
    fsGroup: 1000,
    fsGroupChangePolicy: 'OnRootMismatch',
    seccompProfile: { type: 'RuntimeDefault' },
  });
  expect(container.securityContext).toEqual({
    allowPrivilegeEscalation: false,
    readOnlyRootFilesystem: true,
    capabilities: { drop: ['ALL'] },
  });
});

test('probes ask the health path and outlast a wait for the old lock, and a stop can finish', async () => {
  const { spec, container } = podOf(await manifest());
  const { startupProbe, readinessProbe, livenessProbe } = container;
  for (const { httpGet } of [startupProbe, readinessProbe, livenessProbe])
    expect(httpGet).toEqual({ path: '/_studio/v1/health', port: 'http' });
  const startupSeconds = startupProbe.periodSeconds * (startupProbe.failureThreshold ?? 3);
  expect(startupSeconds).toBeGreaterThan(LOCK_WAIT_SECONDS * 2);
  expect(spec.terminationGracePeriodSeconds).toBeGreaterThan(SHUTDOWN_SECONDS * 2);
});

test('the Ingress reaches the server through the Service', async () => {
  const applied = await manifest();
  const { selector, template } = applied.Deployment.spec;
  expect(applied.Service.spec.selector).toEqual(template.metadata.labels);
  expect(selector.matchLabels).toEqual(template.metadata.labels);
  expect(podOf(applied).container.ports).toEqual([{ name: 'http', containerPort: 6170 }]);
  expect(applied.Service.spec.ports).toEqual([{ name: 'http', port: 80, targetPort: 'http' }]);
  expect(applied.Ingress.spec.rules[0].http.paths[0].backend).toEqual({
    service: { name: applied.Service.metadata.name, port: { name: 'http' } },
  });
});

test('the manifest runs the published image by its minor version', async () => {
  const { version } = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
  const minor = version.split('.').slice(0, 2).join('.');
  expect(podOf(await manifest()).container.image).toBe(`ghcr.io/steamfield/openstudio:${minor}`);
});
