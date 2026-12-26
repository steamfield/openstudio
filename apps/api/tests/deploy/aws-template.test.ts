/**
 * The AWS publishing template, evaluated as CloudFormation would for a set of parameters: who may
 * read and write, how CloudFront maps a reader's address to an object, and which headers it adds.
 */
import { afterEach, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { PUBLISHED_CACHE_CONTROL } from '@openstudio/core/published-layout';
import headerRules from '../../../../deploy/publishing/rules/response-headers.json';
import { parseLocalArgs } from '../../src/cli/args';
import { s3Publications } from '../../src/publish/s3';
import { processHarness } from '../helpers/process';

const root = resolve(import.meta.dirname, '../../../..');
const harness = processHarness();
const servers: { stop(force: boolean): unknown }[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await server.stop(true);
  await harness.cleanup();
});

const OWN_HOSTNAME = {
  ReaderHostname: 'cdn.example.org',
  CertificateArn: 'arn:aws:acm:us-east-1:123456789012:certificate/11111111-2222-3333',
};
const CHART = 'c/123456789A/';

/** What AWS knows about the account and the resources it created. */
const CREATED: Record<string, string> = {
  'AWS::AccountId': '123456789012',
  'AWS::Partition': 'aws',
  'AWS::Region': 'eu-west-1',
  'AWS::StackName': 'publishing',
  Bucket: 'publishing-bucket-1a2b3c',
  'Bucket.Arn': 'arn:aws:s3:::publishing-bucket-1a2b3c',
  'Bucket.RegionalDomainName': 'publishing-bucket-1a2b3c.s3.eu-west-1.amazonaws.com',
  CachePolicy: 'cache-policy-id',
  'DirectoryIndex.FunctionMetadata.FunctionARN': 'function-arn',
  Distribution: 'E123EXAMPLE',
  'Distribution.DomainName': 'd111111abcdef8.cloudfront.net',
  'OriginAccessControl.Id': 'access-control-id',
  ResponseHeaders: 'response-headers-id',
  ServerPolicy: 'arn:aws:iam::123456789012:policy/server',
};

type Values = Record<string, string>;

interface Template {
  Parameters: Record<
    string,
    { Default: string; AllowedPattern?: string; AllowedValues?: string[]; MaxLength?: number }
  >;
  Rules: Record<
    string,
    { RuleCondition: unknown; Assertions: { Assert: unknown; AssertDescription: string }[] }
  >;
  Conditions: Record<string, unknown>;
  Resources: Record<string, object>;
  Outputs: Record<string, { Value: unknown }>;
}

/** The evaluated properties these tests read. */
interface Resources {
  Bucket: { DeletionPolicy: string; UpdateReplacePolicy: string; Properties: object };
  BucketPolicy: { Properties: { PolicyDocument: { Statement: object[] } } };
  CachePolicy: { Properties: { CachePolicyConfig: object } };
  DirectoryIndex: { Properties: { AutoPublish: boolean; FunctionCode: string } };
  ResponseHeaders: {
    Properties: {
      ResponseHeadersPolicyConfig: {
        SecurityHeadersConfig: {
          ContentSecurityPolicy: { ContentSecurityPolicy: string };
          ContentTypeOptions?: object;
          ReferrerPolicy: { ReferrerPolicy: string };
        };
        CorsConfig: { AccessControlAllowOrigins: { Items: string[] } };
        CustomHeadersConfig: { Items: { Header: string; Value: string }[] };
      };
    };
  };
  Distribution: {
    Properties: {
      DistributionConfig: {
        Aliases?: string[];
        ViewerCertificate: object;
        DefaultRootObject: string;
        Origins: { OriginPath: string; DomainName: string; OriginAccessControlId: string }[];
        DefaultCacheBehavior: object;
      };
    };
  };
  ServerPolicy: { Properties: { PolicyDocument: { Statement: object[] } } };
}

async function template(): Promise<Template> {
  const text = await readFile(resolve(root, 'deploy/aws/publishing.yaml'), 'utf8');
  return Bun.YAML.parse(text) as Template;
}

/** Resolves one part of the template. A value set to AWS::NoValue is left out, as AWS does. */
function evaluate(part: unknown, known: Values, conditions: Template['Conditions']): unknown {
  const inner = (value: unknown, extra: Values = {}) =>
    evaluate(value, { ...known, ...extra }, conditions);
  if (Array.isArray(part)) return part.map((item) => inner(item)).filter((v) => v !== undefined);
  if (typeof part !== 'object' || part === null) return part;
  const [name, argument] = Object.entries(part)[0] ?? [];
  const list = Array.isArray(argument) ? argument : [argument];
  const lookUp = (key: string) => {
    if (known[key] === undefined) throw new Error(`Nothing in the template is called ${key}`);
    return known[key];
  };
  switch (name) {
    case 'Ref':
      return argument === 'AWS::NoValue' ? undefined : lookUp(argument);
    case 'Fn::GetAtt':
      return lookUp(list.join('.'));
    case 'Fn::Equals':
      return inner(list[0]) === inner(list[1]);
    case 'Fn::Not':
      return !inner(list[0]);
    case 'Fn::If':
      return inner(inner(conditions[list[0]]) ? list[1] : list[2]);
    case 'Fn::Sub': {
      const names = (inner(list[1]) ?? {}) as Values;
      return list[0].replace(
        /\$\{([^}]+)\}/g,
        (_: string, key: string) => names[key] ?? lookUp(key),
      );
    }
  }
  return Object.fromEntries(
    Object.entries(part)
      .map(([key, value]) => [key, inner(value)])
      .filter(([, value]) => value !== undefined),
  );
}

/** Why CloudFormation would refuse these parameters, by parameter name or rule sentence. */
async function refusals(chosen: Values): Promise<string[]> {
  const { Parameters, Rules, Conditions } = await template();
  const values = parameterValues(Parameters, chosen);
  const malformed = Object.entries(Parameters)
    .filter(
      ([name, { AllowedPattern, AllowedValues, MaxLength = 4096 }]) =>
        !new RegExp(AllowedPattern ?? '').test(values[name]) ||
        values[name].length > MaxLength ||
        AllowedValues?.includes(values[name]) === false,
    )
    .map(([name]) => name);
  const broken = Object.values(Rules)
    .filter(({ RuleCondition }) => evaluate(RuleCondition, values, Conditions))
    .flatMap(({ Assertions }) => Assertions)
    .filter(({ Assert }) => !evaluate(Assert, values, Conditions))
    .map(({ AssertDescription }) => AssertDescription);
  return [...malformed, ...broken];
}

function parameterValues(parameters: Template['Parameters'], chosen: Values): Values {
  const defaults = Object.entries(parameters).map(([name, { Default }]) => [name, Default]);
  return { ...Object.fromEntries(defaults), ...chosen };
}

/** The resources and outputs of a stack created with these parameters. */
async function stack(chosen: Values = {}) {
  expect(await refusals(chosen)).toEqual([]);
  const { Parameters, Conditions, Resources, Outputs } = await template();
  const known = { ...CREATED, ...parameterValues(Parameters, chosen) };
  return {
    resources: evaluate(Resources, known, Conditions) as Resources,
    outputs: evaluate(Outputs, known, Conditions) as Record<string, { Value: string }>,
  };
}

const distributionOf = ({ Distribution }: Resources) => Distribution.Properties.DistributionConfig;

/** Runs the template's viewer-request function on one path. */
function rewritten({ DirectoryIndex }: Resources, uri: string): string {
  const event = { request: { method: 'GET', uri, querystring: {}, headers: {} } };
  const code = `${DirectoryIndex.Properties.FunctionCode}\nhandler(event).uri`;
  return runInNewContext(code, { event });
}

/** The key CloudFront asks the bucket for when a reader opens `path`. */
function objectKey(resources: Resources, path: string): string {
  const { DefaultRootObject, Origins } = distributionOf(resources);
  const uri = path === '/' ? `/${DefaultRootObject}` : rewritten(resources, path);
  return `${Origins[0].OriginPath}${uri}`.slice(1);
}

/** The headers the policy adds to every response, and those only cross-origin requests get. */
function addedHeaders({ ResponseHeaders }: Resources) {
  const config = ResponseHeaders.Properties.ResponseHeadersPolicyConfig;
  const security = config.SecurityHeadersConfig;
  return {
    every: {
      'Content-Security-Policy': security.ContentSecurityPolicy.ContentSecurityPolicy,
      ...(security.ContentTypeOptions ? { 'X-Content-Type-Options': 'nosniff' } : {}),
      'Referrer-Policy': security.ReferrerPolicy.ReferrerPolicy,
      ...Object.fromEntries(config.CustomHeadersConfig.Items.map((h) => [h.Header, h.Value])),
    } as Values,
    crossOrigin: {
      'Access-Control-Allow-Origin': config.CorsConfig.AccessControlAllowOrigins.Items.join(),
    },
  };
}

/** The headers a Cloudflare rule sets, with its hostname replaced. */
function ruleHeaders(index: number, address = 'https://cdn.example.org/'): Values {
  const { headers } = headerRules.rules[index].action_parameters;
  return Object.fromEntries(
    Object.entries(headers).map(([name, { value }]) => [
      name,
      value.replaceAll('https://cdn.steamfield.io/', address),
    ]),
  );
}

test.each([
  ['/c/123456789A/', '/c/123456789A/index.html'],
  ['/c/123456789A/v/3/', '/c/123456789A/v/3/index.html'],
  ['/c/123456789A/v/3/data.csv', '/c/123456789A/v/3/data.csv'],
  ['/c/123456789A', '/c/123456789A'],
  ['/runtime/x.js', '/runtime/x.js'],
  ['/runtime/', '/runtime/'],
  ['/elsewhere/', '/elsewhere/'],
])('a request for %s asks for %s', async (requested, served) => {
  expect(rewritten((await stack()).resources, requested)).toBe(served);
});

test('responses carry the same headers as the Cloudflare rules, with your hostname', async () => {
  const { every, crossOrigin } = addedHeaders((await stack(OWN_HOSTNAME)).resources);
  expect(every).toEqual(ruleHeaders(0));
  expect(crossOrigin).toEqual(ruleHeaders(1) as typeof crossOrigin);
});

test("without a hostname the page policy allows only the page's own origin", async () => {
  const { every } = addedHeaders((await stack()).resources);
  const named = ruleHeaders(0)['Content-Security-Policy'];
  expect(every['Content-Security-Policy']).toBe(
    named
      .replaceAll('https://cdn.example.org/runtime/', "'self'")
      .replaceAll('https://cdn.example.org/', "'self'"),
  );
});

test('allowing search engines removes only the noindex header', async () => {
  const { resources } = await stack({ ...OWN_HOSTNAME, AllowIndexing: 'true' });
  const { 'X-Robots-Tag': noindex, ...rest } = ruleHeaders(0);
  expect(noindex).toBe('noindex');
  expect(addedHeaders(resources).every).toEqual(rest);
});

test('the bucket is private, outlives the stack, and is read only by this distribution', async () => {
  const { Bucket, BucketPolicy } = (await stack({ KeyPrefix: 'team/charts' })).resources;
  expect([Bucket.DeletionPolicy, Bucket.UpdateReplacePolicy]).toEqual(['Retain', 'Retain']);
  expect(Bucket.Properties).toMatchObject({
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    },
  });
  const byThisDistribution = {
    Effect: 'Allow',
    Principal: { Service: 'cloudfront.amazonaws.com' },
    Condition: {
      StringEquals: {
        'AWS:SourceArn': 'arn:aws:cloudfront::123456789012:distribution/E123EXAMPLE',
      },
    },
  };
  expect(BucketPolicy.Properties.PolicyDocument.Statement).toEqual([
    {
      ...byThisDistribution,
      Sid: 'DistributionReadsPublishedFiles',
      Action: 's3:GetObject',
      Resource: `${CREATED['Bucket.Arn']}/team/charts/*`,
    },
    {
      ...byThisDistribution,
      Sid: 'MissingFilesAnswer404',
      Action: 's3:ListBucket',
      Resource: CREATED['Bucket.Arn'],
    },
  ]);
});

test('the root address asks for a file, never for the bucket or folder that would be listed', async () => {
  const { resources } = await stack();
  expect(distributionOf(resources).DefaultRootObject).toBe('index.html');
  expect(objectKey(resources, '/')).toBe('charts/index.html');
});

test("the server's policy changes files in its folder only, and can tell a missing one", async () => {
  const { ServerPolicy } = (await stack({ KeyPrefix: 'team/charts' })).resources;
  expect(ServerPolicy.Properties.PolicyDocument.Statement).toEqual([
    {
      Sid: 'PublishedFiles',
      Effect: 'Allow',
      Action: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'],
      Resource: `${CREATED['Bucket.Arn']}/team/charts/*`,
    },
    {
      Sid: 'MissingFilesAnswer404',
      Effect: 'Allow',
      Action: 's3:ListBucket',
      Resource: CREATED['Bucket.Arn'],
    },
  ]);
});

test('caching follows each file and ignores query strings, headers and cookies', async () => {
  const { resources } = await stack();
  expect(resources.CachePolicy.Properties.CachePolicyConfig).toMatchObject({
    MinTTL: 0,
    DefaultTTL: 0,
    MaxTTL: 31_536_000,
    ParametersInCacheKeyAndForwardedToOrigin: {
      CookiesConfig: { CookieBehavior: 'none' },
      HeadersConfig: { HeaderBehavior: 'none' },
      QueryStringsConfig: { QueryStringBehavior: 'none' },
    },
  });
  // No origin request policy, which could send the query string to S3 all the same.
  expect(distributionOf(resources).DefaultCacheBehavior).toEqual({
    TargetOriginId: 'published-files',
    ViewerProtocolPolicy: 'redirect-to-https',
    AllowedMethods: ['GET', 'HEAD'],
    CachedMethods: ['GET', 'HEAD'],
    Compress: true,
    CachePolicyId: 'cache-policy-id',
    ResponseHeadersPolicyId: 'response-headers-id',
    FunctionAssociations: [{ EventType: 'viewer-request', FunctionARN: 'function-arn' }],
  });
  expect(resources.DirectoryIndex.Properties.AutoPublish).toBe(true);
});

test('a hostname and its certificate are used together, or CloudFront supplies both', async () => {
  const own = distributionOf((await stack(OWN_HOSTNAME)).resources);
  expect([own.Aliases, own.ViewerCertificate]).toEqual([
    ['cdn.example.org'],
    {
      AcmCertificateArn: OWN_HOSTNAME.CertificateArn,
      MinimumProtocolVersion: 'TLSv1.2_2021',
      SslSupportMethod: 'sni-only',
    },
  ]);
  const supplied = distributionOf((await stack()).resources);
  expect([supplied.Aliases, supplied.ViewerCertificate]).toEqual([
    undefined,
    { CloudFrontDefaultCertificate: true },
  ]);
});

test('one without the other is refused before anything is created', async () => {
  const { ReaderHostname, CertificateArn } = OWN_HOSTNAME;
  expect(await refusals({ ReaderHostname })).toEqual([
    'Set CertificateArn to a certificate that covers ReaderHostname.',
  ]);
  expect(await refusals({ CertificateArn })).toEqual([
    'Set ReaderHostname to the hostname CertificateArn is for.',
  ]);
});

test.each([
  ['ReaderHostname', 'https://cdn.example.org'],
  ['CertificateArn', OWN_HOSTNAME.CertificateArn.replace('us-east-1', 'eu-west-1')],
])('%s refuses %s', async (parameter, value) => {
  expect(await refusals({ ...OWN_HOSTNAME, [parameter]: value })).toEqual([parameter]);
});

/** The server's bucket settings, from the template's output lines pasted into its environment. */
async function pastedSettings(chosen: Values) {
  const { resources, outputs } = await stack(chosen);
  const lines = Object.values(outputs)
    .map(({ Value }) => Value)
    .filter((value) => value.startsWith('OPENSTUDIO_'));
  const env = Object.fromEntries(lines.map((line) => line.split(/=(.*)/s).slice(0, 2)));
  const { accounts } = parseLocalArgs(['local', '/data'], {
    OPENSTUDIO_ACCOUNTS: '1',
    OPENSTUDIO_PUBLIC_URL: 'https://charts.example.org',
    OPENSTUDIO_SECRET: 's'.repeat(64),
    ...env,
  });
  const bucket = accounts?.publishing?.bucket;
  if (!bucket) throw new Error('The outputs did not turn on bucket publishing.');
  return { resources, bucket };
}

test.each([
  [{}, 'https://d111111abcdef8.cloudfront.net/', 'charts'],
  [{ ...OWN_HOSTNAME, KeyPrefix: 'team/charts' }, 'https://cdn.example.org/', 'team/charts'],
])(
  'with parameters %j the pasted settings publish where readers look',
  async (chosen, base, prefix) => {
    const { resources, bucket } = await pastedSettings(chosen);
    expect(bucket).toEqual({
      endpoint: 'https://s3.eu-west-1.amazonaws.com',
      region: 'eu-west-1',
      bucket: CREATED.Bucket,
      prefix,
      credentials: 'aws',
      base,
    });
    const uploads: string[] = [];
    const endpoint = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch(request) {
        uploads.push(new URL(request.url).pathname);
        return new Response();
      },
    });
    servers.push(endpoint);
    await s3Publications({
      ...bucket,
      endpoint: endpoint.url.origin,
      credentials: { accessKeyId: 'test', secretAccessKey: 'private' },
    }).put({ key: `${CHART}index.html`, cache: 'stable', contentType: 'text/html', contents: '' });
    const { pathname } = new URL(CHART, bucket.base);
    expect(distributionOf(resources).Origins).toMatchObject([
      {
        DomainName: CREATED['Bucket.RegionalDomainName'],
        OriginAccessControlId: 'access-control-id',
      },
    ]);
    expect(uploads).toEqual([`/${CREATED.Bucket}/${objectKey(resources, pathname)}`]);
  },
);

test.each([
  'charts',
  'team/charts',
  'a.b_c-1',
  '',
  '/charts',
  'charts/',
  'a//b',
  '.a',
  'a b',
  'a*',
])('the template takes the prefix "%s" only if the server does', async (prefix) => {
  const accepted = (await refusals({ KeyPrefix: prefix })).length === 0;
  // The server also runs without a prefix. The template always sets one.
  expect(accepted).toBe(/^[a-z]/.test(prefix) && !/\/$|\/\/|[ *]/.test(prefix));
  if (accepted) expect((await pastedSettings({ KeyPrefix: prefix })).bucket.prefix).toBe(prefix);
});

/** A host that answers readers as the distribution would, under `folder` on its own address. */
function readerHost(resources: Resources, folder: string) {
  const shared = `runtime/${'a'.repeat(64)}/runtime.js`;
  const font = `fonts/${'b'.repeat(64)}.woff2`;
  const { every, crossOrigin } = addedHeaders(resources);
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request) {
      const base = `${server.url.origin}${folder}`;
      const page = `<script type="module" src="${base}${shared}"></script><style>src: url("${base}${font}")</style>`;
      const files: Record<string, { contents: string; cacheControl: string }> = {
        [`${CHART}index.html`]: { contents: page, cacheControl: PUBLISHED_CACHE_CONTROL.stable },
        [`${CHART}v/1/index.html`]: {
          contents: page,
          cacheControl: PUBLISHED_CACHE_CONTROL.version,
        },
        [`${CHART}v/1/fallback.png`]: {
          contents: '',
          cacheControl: PUBLISHED_CACHE_CONTROL.version,
        },
        [shared]: { contents: '', cacheControl: PUBLISHED_CACHE_CONTROL.shared },
        [font]: { contents: '', cacheControl: PUBLISHED_CACHE_CONTROL.shared },
      };
      const path = new URL(request.url).pathname.slice(folder.length - 1);
      const file = files[objectKey(resources, path).replace(/^charts\//, '')];
      const headers = Object.entries({
        ...every,
        ...(request.headers.has('origin') ? crossOrigin : {}),
        ...(file ? { 'Cache-Control': file.cacheControl } : {}),
      }).map(([name, value]): [string, string] => [
        name,
        value.replaceAll('https://cdn.example.org/', base),
      ]);
      return new Response(file?.contents ?? '', { status: file ? 200 : 404, headers });
    },
  });
  servers.push(server);
  return `${server.url.origin}${folder}`;
}

const verify = (base: string) =>
  harness.command(['bun', 'deploy/publishing/verify.ts', base, '123456789A', '1'], root);

test.each([
  ['your hostname', OWN_HOSTNAME, '/'],
  ['the CloudFront hostname', {}, '/'],
  ['a folder on a shared hostname', OWN_HOSTNAME, '/desk/'],
])('the checker passes a chart served from %s', async (_, chosen, folder) => {
  const base = readerHost((await stack(chosen)).resources, folder);
  expect(await verify(base)).toEqual({
    status: 0,
    stdout: 'All publication rules hold.\n',
    stderr: '',
  });
});

test("the checker refuses a policy that trusts a shared hostname's other folders", async () => {
  const base = readerHost((await stack()).resources, '/desk/');
  const { status, stderr } = await verify(base);
  expect(status).toBe(1);
  expect(stderr.split('\n')[0]).toStartWith(
    `${CHART}: Content-Security-Policy is default-src 'none'; script-src 'self'; `,
  );
});
