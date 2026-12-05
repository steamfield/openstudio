/**
 * Moves Astro's CSP meta tag to directly after `<meta charset>` in every built page.
 * Astro writes it at the end of `<head>`, after the inline scripts, and a policy given
 * in a meta tag only covers what the browser parses after it: the head's inline
 * scripts (the legacy-hash forwarder, the theme script, the reveal gate) would run
 * unchecked. The site shares its origin with the editor (plans/deliver-landing-site.md,
 * Decision 1), so every script on it must be under the policy.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';

/** A built page without the charset or CSP meta tag the move needs. */
export class CspPlacementError extends Error {
  override name = 'CspPlacementError';
}

const CHARSET = /<meta charset="utf-8"\s*\/?>/i;
const POLICY = /<meta http-equiv="content-security-policy" content="[^"]*"\s*\/?>/i;

/**
 * Returns `html` with its CSP meta tag moved to directly after its charset meta tag.
 * @throws {CspPlacementError} When the page has no charset or no CSP meta tag, naming `file`.
 */
export function placePolicyFirst(html: string, file: string): string {
  const policy = html.match(POLICY)?.[0];
  if (!policy) throw new CspPlacementError(`${file} has no CSP meta tag to move.`);
  const rest = html.replace(policy, '');
  const charset = rest.match(CHARSET)?.[0];
  if (!charset) {
    throw new CspPlacementError(
      `${file} has no <meta charset="utf-8"> to put the CSP meta tag after.`,
    );
  }
  // A function replacement keeps `$&` and other patterns in the policy literal.
  return rest.replace(charset, () => `${charset}${policy}`);
}

/** The Astro integration: rewrites every `.html` file in the build output. */
export function cspFirstIntegration(): AstroIntegration {
  return {
    name: 'openstudio:csp-first',
    hooks: {
      'astro:build:done': ({ dir }) => {
        const dist = fileURLToPath(dir);
        const pages = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((file) =>
          file.endsWith('.html'),
        );
        for (const file of pages) {
          const path = join(dist, file);
          writeFileSync(path, placePolicyFirst(readFileSync(path, 'utf8'), file));
        }
      },
    },
  };
}
