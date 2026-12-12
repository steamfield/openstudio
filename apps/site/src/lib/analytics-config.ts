/**
 * The site build's analytics settings: whether PostHog ships, with which key, and the CSP
 * `connect-src` directive that lets it reach its hosts. `astro.config.mjs` calls
 * `analyticsConfig` once and refuses a production build that would ship with analytics off.
 */
import { loadEnv } from 'vite';

/** PostHog's US cloud, where events go when no host is set. */
const DEFAULT_ANALYTICS_HOST = 'https://us.i.posthog.com';

/** The one host outside the site that every page may reach: GitHub's API, for the star count. */
const GITHUB_API = 'https://api.github.com';

/** What the site build needs to know about analytics. */
export interface AnalyticsConfig {
  /** Whether the build ships analytics and consent code; true exactly when there is a key. */
  ships: boolean;
  /** The PostHog project key, or undefined when analytics is off. */
  key: string | undefined;
  /** The whole `connect-src` directive, such as `connect-src 'self' https://api.github.com`. */
  connectSrc: string;
}

/**
 * Reads the analytics settings for a build in `cwd`. `PUBLIC_` variables come from `env`
 * first, then from the `.env` files Vite reads for `mode`, the same precedence Vite gives
 * `import.meta.env`, so the guard and the CSP see what the bundle sees.
 *
 * @param env - The process environment. Vite's `loadEnv` also reads `PUBLIC_` variables
 *   from `process.env` itself, so pass `process.env` here outside tests.
 * @throws {Error} When the build deploys production (Workers Builds or Pages on `main`)
 *   and no `PUBLIC_POSTHOG_KEY` is set, since it would ship with analytics silently off.
 */
export function analyticsConfig(
  mode: string,
  cwd: string,
  env: Record<string, string | undefined>,
): AnalyticsConfig {
  const publicEnv = { ...loadEnv(mode, cwd, 'PUBLIC_'), ...env };
  const key = publicEnv.PUBLIC_POSTHOG_KEY || undefined;
  if (deploysProduction(env) && !key) {
    throw new Error(
      'PUBLIC_POSTHOG_KEY is not set for a production build. Add it as a Workers Builds build variable (plans/deliver-landing-site.md, Error model).',
    );
  }
  const host = key ? publicEnv.PUBLIC_POSTHOG_HOST || DEFAULT_ANALYTICS_HOST : undefined;
  return {
    ships: key !== undefined,
    key,
    connectSrc: ["connect-src 'self'", ...analyticsHosts(host), GITHUB_API].join(' '),
  };
}

/** Whether this build deploys production: Workers Builds sets WORKERS_CI_BRANCH, Pages CF_PAGES_BRANCH. */
function deploysProduction(env: Record<string, string | undefined>): boolean {
  return env.WORKERS_CI_BRANCH === 'main' || env.CF_PAGES_BRANCH === 'main';
}

/**
 * The hosts outside the site analytics needs to reach, none when it is off. On PostHog's US
 * or EU cloud, posthog-js fetches the project's remote config from the region's assets host
 * (https://us-assets.i.posthog.com/array/<key>/config); a self-hosted or proxied host serves
 * both itself.
 */
function analyticsHosts(host: string | undefined): string[] {
  if (!host) return [];
  const cloudRegion = host.match(/^https:\/\/(us|eu)\.i\.posthog\.com$/)?.[1];
  return cloudRegion ? [host, `https://${cloudRegion}-assets.i.posthog.com`] : [host];
}
