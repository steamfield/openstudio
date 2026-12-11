/**
 * The only module that imports posthog-js. Analytics is off, and the SDK never
 * loads, while the key is empty: the normal state in dev, tests, CI and sandboxes.
 * The caller reads env and passes it in, so this module never touches import.meta.env.
 *
 * Consent: the visitor's Steamfield banner choice (the shared `sf-consent` cookie,
 * read through a consent store) is the single source of truth, and PostHog's own
 * consent state follows it. Until the visitor accepts, PostHog runs cookieless and
 * stores nothing on the device; heatmaps run only after Accept, and a withdrawal
 * turns them off and removes what PostHog stored. There are no session recordings:
 * the site shares its origin with the editor (plans/deliver-landing-site.md,
 * Decision 1), so PostHog may not load code from its CDN, where the recorder lives.
 */

import type { BeforeSendFn, PostHog, PostHogConfig } from 'posthog-js';
import type { EventName, EventProps } from './events';

/** The visitor's decision: null while undecided. */
export type Consent = 'granted' | 'denied' | null;

/**
 * The shape of @steamfield/ui/consent's store, typed here so this module doesn't
 * import the UI package. `subscribe` calls the listener after every change in this
 * tab; a choice made in another tab reaches this one on its next page load.
 */
export type ConsentStore = {
  getState(): Consent;
  subscribe(listener: () => void): () => void;
};

/** What the layout passes in from env and the page's consent store. */
export type AnalyticsConfig = {
  key: string | undefined;
  /** Empty means PostHog US cloud. */
  host?: string | undefined;
  /** Stamped as `site` on every event, so one PostHog project can tell the sites apart. */
  site: string;
  /**
   * Without a store nothing reconciles PostHog with `sf-consent`, so PostHog's own
   * consent record decides: cookieless unless a grant on a sibling steamfield.io
   * site is in the shared `.steamfield.io` cookie. BaseLayout always passes a store.
   */
  consent?: ConsentStore | undefined;
};

type Loader = () => Promise<{ default: Pick<PostHog, 'init'> }>;
type Client = Pick<
  PostHog,
  | 'capture'
  | 'opt_in_capturing'
  | 'clear_opt_in_out_capturing'
  | 'get_explicit_consent_status'
  | 'set_config'
>;
type Call = (client: Client) => void;

// Calls made before the SDK loads wait here, up to a limit.
const QUEUE_LIMIT = 50;
let client: Client | undefined;
let queue: Call[] | undefined;
let warned = false;

function send(call: Call) {
  if (client) return call(client);
  if (!queue) return; // Not initialized, or no key: a silent no-op.
  if (queue.length >= QUEUE_LIMIT) {
    if (!warned) console.warn('analytics: queue full, dropping calls');
    warned = true;
    return;
  }
  queue.push(call);
}

// Make PostHog's consent match the visitor's choice. Granted opts in (persistence on).
// Undecided and declined both return it to pending, which with
// opt_out_capturing_by_default counts as rejected: persistence off, its cookie,
// localStorage and sessionStorage entries removed (the window id by forgetWindow),
// and the next event cookieless. Declining stores nothing, not even PostHog's own
// opt-out record.
//
// Heatmaps run only after Accept, so they follow the same choice: switched on for
// granted (on every load, not only when PostHog's status changes, since they start
// off at init) and off otherwise.
function applyConsent(c: Client, consent: Consent, key: string) {
  const status = c.get_explicit_consent_status();
  if (consent === 'granted') {
    if (status !== 'granted') c.opt_in_capturing();
    c.set_config({ capture_heatmaps: true });
    return;
  }
  c.set_config({ capture_heatmaps: false });
  if (status !== 'pending') c.clear_opt_in_out_capturing();
  // Even when PostHog is already pending: consent withdrawn in another tab leaves
  // this tab's window id behind until a page here loads.
  forgetWindow(key);
}

// posthog-js keeps the tab's window id in sessionStorage after consent is withdrawn
// (its session manager is torn down without removing it). The names follow its
// default persistence name, the project key; the withdrawal tests fail if an
// upgrade changes them.
function forgetWindow(key: string) {
  try {
    sessionStorage.removeItem(`ph_${key}_window_id`);
    sessionStorage.removeItem(`ph_${key}_primary_window_exists`);
  } catch {
    // Storage is blocked, so posthog-js couldn't have written these either.
  }
}

// Events that exist only after Accept. posthog-js's heatmaps don't check consent once
// their listeners are attached, so this is a floor under applyConsent: a page restored
// from the back-forward cache after a decline on a sibling site, before the pageshow
// handler below runs, still sends none of them.
const CONSENTED_ONLY = new Set(['$$heatmap', '$dead_click', '$snapshot']);

// A registered super property isn't enough for site: opt_in_capturing() resets super
// properties and captures the initial $pageview (and $opt_in) before it returns, so
// those events would go out without it. Stamping each event as it leaves covers them.
function beforeSend(site: string): BeforeSendFn {
  return (event) => {
    if (!event) return null;
    const granted = client?.get_explicit_consent_status() === 'granted';
    if (CONSENTED_ONLY.has(event.event) && !granted) return null;
    return { ...event, properties: { ...event.properties, site } };
  };
}

// A page restored from the back-forward cache keeps its consent store's old state,
// but PostHog's consent record is a cookie, which a decline in another tab may have
// cleared. Re-read it and withdraw here too if it's gone.
function onRestore(c: Client, key: string) {
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted || c.get_explicit_consent_status() === 'granted') return;
    c.set_config({ capture_heatmaps: false });
    c.clear_opt_in_out_capturing();
    forgetWindow(key);
  });
}

function onLoaded(instance: Client, key: string, store: ConsentStore | undefined) {
  // Runs before posthog-js captures the deferred first $pageview, so that pageview
  // already reflects the stored choice.
  if (store) {
    applyConsent(instance, store.getState(), key);
    store.subscribe(() => send((c) => applyConsent(c, store.getState(), key)));
  }
  onRestore(instance, key);
  client = instance;
  for (const call of queue ?? []) call(instance);
  queue = undefined;
}

// posthog-js spreads this over its defaults, so the logs key must be present and
// undefined; the cast keeps exactOptionalPropertyTypes happy across sites.
type Extensions = NonNullable<PostHogConfig['__extensionClasses']>;
const withoutLogs = { logs: undefined } as unknown as Extensions;

/**
 * posthog-js and its web vitals extension, both from this site's bundle. With
 * `disable_external_dependency_loading` (and a CSP that allows only this site's
 * scripts) posthog-js can't fetch the extension from its CDN, so the bundle
 * registers it on `window.__PosthogExtensions__` first.
 */
const loadPostHog: Loader = async () => {
  await import('posthog-js/dist/web-vitals');
  return import('posthog-js');
};

/** Returns true when this call starts analytics for the page. */
export async function initAnalytics(
  config: AnalyticsConfig,
  load: Loader = loadPostHog,
): Promise<boolean> {
  const { key } = config;
  if (!key || typeof window === 'undefined' || queue || client) return false;
  queue = [];
  let posthog: Pick<PostHog, 'init'>;
  try {
    ({ default: posthog } = await load());
  } catch {
    // An ad blocker or a network failure stopped the SDK: analytics is optional, so
    // drop the queue and leave it off; later calls are no-ops and nothing rejects.
    queue = undefined;
    return false;
  }
  posthog.init(key, {
    api_host: config.host || 'https://us.i.posthog.com',
    // Pinned dated snapshot; the options below win over it. Move on purpose when
    // upgrading after checking what the new snapshot changes.
    defaults: '2026-08-30',
    person_profiles: 'identified_only',
    capture_pageview: 'history_change',
    // URLs without their hash, so hashes never ride on events.
    disable_capture_url_hashes: true,
    // Cookieless until the visitor accepts; then a cookie on this host only, so the
    // editor's sibling sites never read it.
    cookieless_mode: 'on_reject',
    opt_out_capturing_by_default: true,
    persistence: 'localStorage+cookie',
    cross_subdomain_cookie: false,
    opt_out_capturing_persistence_type: 'cookie',
    // Nothing loads from PostHog's CDN: the host's CSP allows only this site's own
    // scripts (plans/deliver-landing-site.md, Decision 1).
    disable_external_dependency_loading: true,
    // For every visitor, cookieless included: clicks and form submissions (autocapture,
    // which never sends input values unless an element opts in with data-ph-capture-value),
    // and web vitals. Network timing stays off because request URLs can carry queries.
    autocapture: true,
    // The plain web vitals flavor, the one bundled above: attribution would ask
    // for another script, and it reports page elements this site doesn't need.
    capture_performance: { web_vitals: true, web_vitals_attribution: false, network_timing: false },
    // Never recorded; heatmaps after Accept only, which applyConsent starts.
    disable_session_recording: true,
    capture_heatmaps: false,
    // Off here rather than left to the project's remote config, so turning one on is a
    // code change.
    capture_dead_clicks: false,
    capture_exceptions: false,
    disable_surveys: true,
    disable_conversations: true,
    disable_product_tours: true,
    // The one remote-config switch with no client override: a project with Logs'
    // console capture on would patch the console and ship its output for every visitor,
    // cookieless included. Leaving the logs extension out keeps that off.
    __extensionClasses: withoutLogs,
    // Remote config loads on every page (posthog-js starts a recording only when it
    // says replay is on); the options above win over what it switches on, except where
    // noted. Feature flags stay off, so /flags is never requested.
    advanced_disable_feature_flags: true,
    advanced_disable_feature_flags_on_first_load: true,
    before_send: beforeSend(config.site),
    loaded: (instance) => onLoaded(instance, key, config.consent),
  });
  return true;
}

/** Captures one catalog event, queued until the SDK has loaded. */
export function track(event: EventName, props?: EventProps): void {
  send((c) => c.capture(event, props));
}
