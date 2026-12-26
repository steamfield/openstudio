/**
 * Read-only check of a live publication address against the rules in ./rules, on any CDN.
 * It sends only GET requests and changes nothing in the CDN or the bucket.
 *
 * Usage: bun deploy/publishing/verify.ts <base> <public id> <version> [--indexable]
 * Example: bun deploy/publishing/verify.ts https://cdn.steamfield.io/ 123456789A 1
 * The base is the server's OPENSTUDIO_PUBLISH_URL with a slash at the end, path included.
 */
import { PUBLISHED_CACHE_CONTROL } from '../../packages/core/src/published-layout';
import headerRules from './rules/response-headers.json';

const POLICY = 'Content-Security-Policy';

/** The values accepted for each header a response must carry. */
type ExpectedHeaders = Record<string, string[]>;

/** What one request must answer, and the headers that must come with it. */
interface Probe {
  path: string;
  status: number;
  headers: ExpectedHeaders;
  requestHeaders?: Record<string, string>;
}

/** The headers one response rule sets, with this installation's address in the page policy. */
function ruleHeaders(index: number, base: string): ExpectedHeaders {
  const rule = headerRules.rules[index];
  if (!rule) throw new Error(`rules/response-headers.json has no rule ${index}`);
  return Object.fromEntries(
    Object.entries(rule.action_parameters.headers).map(([name, header]) => [
      name,
      name === POLICY ? pagePolicies(header.value, base) : [header.value],
    ]),
  );
}

/**
 * The page policies that suit an installation at `base`. A hostname used only for charts may say
 * 'self' instead of its address. On a shared one that would let other folders' scripts run.
 */
function pagePolicies(rulePolicy: string, base: string): string[] {
  const addressed = rulePolicy.replace(/https:\/\/[^/\s]+\//g, () => base);
  if (new URL(base).pathname !== '/') return [addressed];
  const self = addressed.replaceAll(`${base}runtime/`, "'self'").replaceAll(base, "'self'");
  return [addressed, self];
}

/** What to check: one published chart and version, at one installation. */
interface Publication {
  base: string;
  publicId: string;
  version: string;
  /** Paths of the runtime module and the font the page loads. */
  sharedPaths: string[];
  indexable: boolean;
}

/** Lists the requests to make for one published chart and version. */
function probes({ base, publicId, version, sharedPaths, indexable }: Publication) {
  const page = ruleHeaders(0, base);
  if (indexable) delete page['X-Robots-Tag'];
  const cors = { ...page, ...ruleHeaders(1, base) };
  const stable = { ...page, 'Cache-Control': [PUBLISHED_CACHE_CONTROL.stable] };
  const versioned = { ...page, 'Cache-Control': [PUBLISHED_CACHE_CONTROL.version] };
  const list: Probe[] = [
    { path: `c/${publicId}/`, status: 200, headers: stable },
    { path: `c/${publicId}/index.html`, status: 200, headers: stable },
    { path: `c/${publicId}/v/${version}/`, status: 200, headers: versioned },
    { path: `c/${publicId}/v/${version}/fallback.png`, status: 200, headers: versioned },
    { path: `c/${publicId}/missing-object.html`, status: 404, headers: {} },
  ];
  for (const path of sharedPaths)
    list.push({
      path,
      status: 200,
      headers: { ...cors, 'Cache-Control': [PUBLISHED_CACHE_CONTROL.shared] },
      requestHeaders: { Origin: 'null' },
    });
  return list;
}

/** Compares one response with its probe and returns a sentence per mismatch. */
function mismatches(probe: Probe, response: Response): string[] {
  const found: string[] = [];
  if (response.status !== probe.status)
    found.push(`${probe.path}: status ${response.status}, expected ${probe.status}`);
  for (const [name, accepted] of Object.entries(probe.headers)) {
    const actual = response.headers.get(name);
    if (actual === null || !accepted.includes(actual))
      found.push(
        `${probe.path}: ${name} is ${actual ?? 'missing'}, expected ${accepted.join(' or ')}`,
      );
  }
  return found;
}

/** Finds the first shared file under `folder` that the page refers to, relative to the base. */
function sharedIn(page: string, base: string, folder: 'runtime' | 'fonts'): string | null {
  const start = page.indexOf(`${base}${folder}/`);
  if (start < 0) return null;
  const end = page.slice(start).search(/["')\s]/);
  return page.slice(start + base.length, end < 0 ? undefined : start + end);
}

/** Runs every probe once and prints the mismatches. Exits 1 when any were found. */
async function main(argv: string[]) {
  const [base, publicId, version] = argv.filter((arg) => !arg.startsWith('--'));
  if (!base?.endsWith('/') || !publicId || !version) {
    console.error(
      'Usage: bun deploy/publishing/verify.ts <base ending in /> <public id> <version> [--indexable]',
    );
    return 2;
  }
  const page = await (await fetch(`${base}c/${publicId}/`, { redirect: 'manual' })).text();
  const runtime = sharedIn(page, base, 'runtime');
  const font = sharedIn(page, base, 'fonts');
  const found: string[] = runtime ? [] : ['stable page: no runtime module found to check CORS on'];
  // A chart with only system fonts loads nothing from fonts/, so its CORS rule can't be probed.
  if (!font) console.log('The stable page loads no shared font, so fonts/ CORS was not checked.');
  const shared = [runtime, font].filter((path) => path !== null);
  const indexable = argv.includes('--indexable');
  for (const probe of probes({ base, publicId, version, sharedPaths: shared, indexable })) {
    const response = await fetch(`${base}${probe.path}`, {
      headers: probe.requestHeaders,
      redirect: 'manual',
    });
    await response.body?.cancel();
    found.push(...mismatches(probe, response));
  }
  for (const line of found) console.error(line);
  console.log(found.length === 0 ? 'All publication rules hold.' : `${found.length} mismatches.`);
  return found.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
