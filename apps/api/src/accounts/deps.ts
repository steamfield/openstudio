/** What accounts mode's guard, pages and routes share; built once by `main.ts`. */
import type { AssistantDeps } from '../assistant-proxy/deps';
import type { Audit } from '../audit';
import type { SqlDatabase } from '../db/sqlite';
import type { Site } from '../public-url';
import type { Auth } from './auth';
import type { Backoff } from './backoff';
import type { LinkClock } from './links';
import type { LinkMailer } from './mail';
import type { OidcSettings } from './oidc/settings';
import type { Sessions } from './sessions';
import type { SetupCodeFile } from './setup';

/** The accounts-mode services one server shares. */
export interface AccountsDeps {
  /** Public account-page fonts keyed by their source file names. */
  pageFonts: ReadonlyMap<string, Uint8Array>;
  assistant: AssistantDeps;
  audit: Audit;
  mail?: LinkMailer;
  oidc?: OidcSettings;
  backupKey?: string;
  db: SqlDatabase;
  auth: Auth;
  sessions: Sessions;
  backoff: Backoff;
  setupFile: SetupCodeFile;
  /** Wall-clock time and randomness for links, tokens and expiry checks. */
  clock: LinkClock;
  /** The public URL; accounts mode always has one. */
  site: Site;
}
