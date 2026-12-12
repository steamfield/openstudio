import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyticsConfig } from './analytics-config';

const GUARD_MESSAGE =
  'PUBLIC_POSTHOG_KEY is not set for a production build. Add it as a Workers Builds build variable (plans/deliver-landing-site.md, Error model).';
const WITHOUT_ANALYTICS = "connect-src 'self' https://api.github.com";

let siteRoot: string;
beforeEach(() => {
  siteRoot = mkdtempSync(join(tmpdir(), 'openstudio-analytics-'));
  // Vite's loadEnv also reads PUBLIC_ variables from process.env, and the site project sets
  // an empty key there; clear both so only the test's env and .env files decide.
  vi.stubEnv('PUBLIC_POSTHOG_KEY', undefined);
  vi.stubEnv('PUBLIC_POSTHOG_HOST', undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(siteRoot, { recursive: true, force: true });
});

const writeDotEnv = (text: string) => writeFileSync(join(siteRoot, '.env'), text);

describe('analyticsConfig', () => {
  it.each([
    { WORKERS_CI_BRANCH: 'main' },
    { CF_PAGES_BRANCH: 'main' },
    { WORKERS_CI_BRANCH: 'main', PUBLIC_POSTHOG_KEY: '' },
  ])('refuses a production build without a key, naming the variable (%o)', (env) => {
    expect(() => analyticsConfig('production', siteRoot, env)).toThrow(GUARD_MESSAGE);
  });

  it('builds a preview branch without a key, shipping no analytics and allowing no analytics host', () => {
    expect(analyticsConfig('production', siteRoot, { WORKERS_CI_BRANCH: 'preview' })).toEqual({
      ships: false,
      key: undefined,
      connectSrc: WITHOUT_ANALYTICS,
    });
  });

  it('reads the key and host from a .env file, for the production guard and connect-src', () => {
    writeDotEnv(
      'PUBLIC_POSTHOG_KEY=openstudio-env-probe-key\nPUBLIC_POSTHOG_HOST=https://eu.posthog-probe.example\n',
    );
    expect(analyticsConfig('production', siteRoot, { WORKERS_CI_BRANCH: 'main' })).toEqual({
      ships: true,
      key: 'openstudio-env-probe-key',
      connectSrc: "connect-src 'self' https://eu.posthog-probe.example https://api.github.com",
    });
  });

  it('prefers the environment over the .env file for the key and the host', () => {
    writeDotEnv('PUBLIC_POSTHOG_KEY=file-key\nPUBLIC_POSTHOG_HOST=https://file.example\n');
    expect(
      analyticsConfig('production', siteRoot, {
        PUBLIC_POSTHOG_KEY: 'env-key',
        PUBLIC_POSTHOG_HOST: 'https://env.example',
      }),
    ).toEqual({
      ships: true,
      key: 'env-key',
      connectSrc: "connect-src 'self' https://env.example https://api.github.com",
    });
  });

  it('turns analytics off when the environment sets an empty key over a .env key', () => {
    writeDotEnv('PUBLIC_POSTHOG_KEY=file-key\n');
    expect(analyticsConfig('production', siteRoot, { PUBLIC_POSTHOG_KEY: '' })).toEqual({
      ships: false,
      key: undefined,
      connectSrc: WITHOUT_ANALYTICS,
    });
  });

  it.each([
    ['us', 'https://us.i.posthog.com', 'https://us-assets.i.posthog.com'],
    ['eu', 'https://eu.i.posthog.com', 'https://eu-assets.i.posthog.com'],
  ])('allows the %s cloud host and its assets host for remote config', (_, host, assets) => {
    expect(
      analyticsConfig('production', siteRoot, {
        PUBLIC_POSTHOG_KEY: 'k',
        PUBLIC_POSTHOG_HOST: host,
      }).connectSrc,
    ).toBe(`connect-src 'self' ${host} ${assets} https://api.github.com`);
  });

  it('defaults to the US cloud when a key has no host', () => {
    expect(analyticsConfig('production', siteRoot, { PUBLIC_POSTHOG_KEY: 'k' }).connectSrc).toBe(
      "connect-src 'self' https://us.i.posthog.com https://us-assets.i.posthog.com https://api.github.com",
    );
  });

  it('adds no assets host for a proxy that only looks like the cloud', () => {
    expect(
      analyticsConfig('production', siteRoot, {
        PUBLIC_POSTHOG_KEY: 'k',
        PUBLIC_POSTHOG_HOST: 'https://us.i.posthog.com.proxy.example',
      }).connectSrc,
    ).toBe("connect-src 'self' https://us.i.posthog.com.proxy.example https://api.github.com");
  });

  it('reads the .env file for the mode it is given', () => {
    writeFileSync(join(siteRoot, '.env.development'), 'PUBLIC_POSTHOG_KEY=dev-key\n');
    expect(analyticsConfig('development', siteRoot, {}).key).toBe('dev-key');
    expect(analyticsConfig('production', siteRoot, {}).key).toBeUndefined();
  });
});
