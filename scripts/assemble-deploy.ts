/**
 * Assembles the one folder the studio.steamfield.io Worker serves (plans/deliver-landing-site.md,
 * Decision 1): the site's build at the root and the editor's build copied in as `app/`.
 * Workers reads `_headers` and `_redirects` only at the root of that folder, so the editor's
 * copies are left out; apps/site/public/_headers carries its rules for `/app/*`.
 *
 * Run by `bun run build:deploy` after both builds: `bun scripts/assemble-deploy.ts`.
 */
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/** The editor's place in the deployed folder, and so its URL path (`/app/`). */
export const EDITOR_DIR = 'app';

/** Files Workers reads only at the root, so a copy beneath `app/` would be dead and misleading. */
const ROOT_ONLY_FILES = new Set(['_headers', '_redirects']);

/** A missing build or a path collision: the deploy folder can't be assembled as it stands. */
export class AssembleDeployError extends Error {
  override name = 'AssembleDeployError';
}

/** Where the two builds are; `siteDist` is also the folder that gets assembled. */
export interface DeployInputs {
  siteDist: string;
  webDist: string;
  /** The site and its invitation-only accounts origin have been connected. */
  demo?: boolean;
}

/** Refuses a build folder that is missing or has no `index.html` (an unfinished build). */
function requireBuild(label: string, dir: string): void {
  if (!existsSync(join(dir, 'index.html'))) {
    throw new AssembleDeployError(
      `The ${label} build is missing: ${dir}/index.html does not exist. Run bun run build:deploy, which builds it first.`,
    );
  }
}

/**
 * Copies the editor's build into the site's build as `app/`, leaving out the editor's
 * root-only `_headers` and `_redirects`.
 * @throws {AssembleDeployError} When either build is missing, or the site's build already has an `app` entry.
 */
export function assembleDeploy({ siteDist, webDist, demo }: DeployInputs): void {
  requireBuild('site', siteDist);
  requireBuild('editor', webDist);
  const target = join(siteDist, EDITOR_DIR);
  if (existsSync(target)) {
    throw new AssembleDeployError(
      `${target} already exists, so the editor would be copied over it. The site must not publish anything at /${EDITOR_DIR}/; rebuild the site to clear an earlier assembly.`,
    );
  }
  const html = demo ? readFileSync(join(webDist, 'index.html'), 'utf8') : undefined;
  if (demo && !html?.includes('</head>'))
    throw new AssembleDeployError('The demo editor index needs a closing head tag.');
  cpSync(webDist, target, {
    recursive: true,
    filter: (source) => !ROOT_ONLY_FILES.has(relative(webDist, source)),
  });
  if (html)
    writeFileSync(
      join(target, 'index.html'),
      html.replace('</head>', '<meta name="openstudio-demo" content="/app/"></head>'),
    );
}

if (import.meta.main) {
  const root = resolve(import.meta.dirname, '..');
  const inputs = { siteDist: join(root, 'apps/site/dist'), webDist: join(root, 'apps/web/dist') };
  try {
    assembleDeploy({ ...inputs, demo: process.env.OPENSTUDIO_DEMO === '1' });
    console.log(`Assembled the deploy: ${inputs.siteDist}, with the editor in ${EDITOR_DIR}/`);
  } catch (error) {
    if (!(error instanceof AssembleDeployError)) throw error;
    console.error(`Cannot assemble the deploy. ${error.message}`);
    process.exit(1);
  }
}
