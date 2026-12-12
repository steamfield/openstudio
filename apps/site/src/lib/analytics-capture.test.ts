/**
 * Analytics capture features against the installed posthog-js: autocapture, page URLs, web vitals, heatmaps, recording and
 * the project's remote config with every switch on.
 * @vitest-environment happy-dom
 */

import posthog from 'posthog-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPostHogPipeline, type PostHogPipeline } from '../../tests/helpers/posthog-pipeline';
import { everythingOn } from '../../tests/helpers/posthog-remote-config';
import type { ConsentStore } from './analytics';
import {
  analytics,
  consentStore,
  firstPageview,
  installAnalyticsHarness,
  key,
  newStorage,
  nextPage,
  pipeline,
  start,
} from './analytics-pipeline.test-support';

installAnalyticsHarness();

function clickOn(element: Element) {
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 12, clientY: 34 }));
}

// Heatmaps buffer clicks and send them as one $$heatmap event when they flush, which
// they also do when the page unloads.
function flushHeatmaps() {
  window.dispatchEvent(new Event('beforeunload'));
}

// Elements without attributes: posthog-js walks an element's attributes with for...in, and
// happy-dom's NamedNodeMap yields entries that aren't attributes, so autocapture throws on
// any element that has one. Real browsers don't; the attribute-free page avoids it.
function page() {
  document.body.innerHTML = '<form><input /><button>Search</button></form>';
  const button = document.querySelector('button');
  const input = document.querySelector('input');
  if (!button || !input) throw new Error("the test page didn't render");
  input.value = 'chart with a secret plan';
  return { button, input };
}

// happy-dom's settings for this window; the cast stays in this test.
type IframeSettings = {
  disableIframePageLoading: boolean;
  enableIframePageLoading: boolean;
};
function happyDOMSettings(): IframeSettings {
  return (window as unknown as { happyDOM: { settings: IframeSettings } }).happyDOM.settings;
}
const iframeDefaults = { ...happyDOMSettings() };

// The pageshow a browser fires for a page restored from the back-forward cache.
function restored() {
  const event = new Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: true });
  return event;
}

describe('capture features', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('autocapture counts clicks for a cookieless visitor without input values', async () => {
    const { button, input } = page();
    await start({ consent: consentStore() });
    await firstPageview();
    input.dispatchEvent(new Event('change', { bubbles: true }));
    clickOn(button);
    const clicks = pipeline.captured('$autocapture');
    expect(clicks.length).toBeGreaterThan(0);
    for (const click of clicks) {
      expect(click.properties).toMatchObject({
        site: 'openstudio',
        $cookieless_mode: true,
      });
      expect(JSON.stringify(click.properties)).not.toContain('secret plan');
    }
    expect(newStorage()).toEqual([]);
  });

  it('sends page URLs without the hash', async () => {
    await start({ consent: consentStore() });
    await firstPageview();
    pipeline.clear();
    // posthog-js wraps history.pushState only once per window, for the first instance in
    // this file, so the navigation is announced the way Back would be: popstate, which
    // each instance listens for.
    history.pushState(null, '', '/docs/#secret-heading');
    window.dispatchEvent(new PopStateEvent('popstate'));
    const pageview = await vi.waitFor(() => pipeline.only('$pageview'), { timeout: 10_000 });
    expect(pageview.properties.$current_url).toBe(`${location.origin}/docs/`);
    history.pushState(null, '', '/');
  });

  it('web vitals capture is on for every visitor', async () => {
    await start({ consent: consentStore() });
    expect(pipeline.posthog().webVitalsAutocapture?.isEnabled).toBe(true);
  });

  it('heatmaps stay off before consent', async () => {
    const { button } = page();
    await start({ consent: consentStore() });
    await firstPageview();
    clickOn(button);
    flushHeatmaps();
    expect(pipeline.captured('$$heatmap')).toEqual([]);
    expect(newStorage()).toEqual([]);
  });

  it('heatmaps and recording stay off without a consent store', async () => {
    // Nothing reconciles consent here, so this is the init options alone.
    const { button } = page();
    await start();
    await firstPageview();
    clickOn(button);
    flushHeatmaps();
    expect(pipeline.captured('$$heatmap')).toEqual([]);
    expect(pipeline.posthog().config.disable_session_recording).toBe(true);
  });

  it('heatmaps turn on after accepting, with the site', async () => {
    const { button } = page();
    const store = consentStore();
    await start({ consent: store });
    await firstPageview();
    store.set('granted');
    clickOn(button);
    flushHeatmaps();
    expect(pipeline.only('$$heatmap').properties).toMatchObject({
      site: 'openstudio',
    });
  });

  it('heatmaps turn on for a stored grant', async () => {
    const { button } = page();
    await start({ consent: consentStore('granted') });
    await firstPageview();
    clickOn(button);
    flushHeatmaps();
    expect(pipeline.captured('$$heatmap')).toHaveLength(1);
  });

  it('heatmaps turn on again on the next page after accepting, and recording stays off', async () => {
    // PostHog already holds the grant there, so nothing changes its consent status.
    await start({ consent: consentStore('granted') });
    await firstPageview();
    const next = await nextPage(consentStore('granted'));
    await firstPageview(next);
    const { button } = page();
    clickOn(button);
    flushHeatmaps();
    expect(next.captured('$$heatmap')).toHaveLength(1);
    expect(next.posthog().config.disable_session_recording).toBe(true);
    next.shutdown();
  });

  it('heatmaps stop after a withdrawal', async () => {
    const { button } = page();
    const store = consentStore('granted');
    await start({ consent: store });
    await firstPageview();
    store.set('denied');
    clickOn(button);
    flushHeatmaps();
    expect(pipeline.captured('$$heatmap')).toEqual([]);
  });

  it('recording stays disabled through accepting, declining and resetting the choice', async () => {
    const store = consentStore();
    await start({ consent: store });
    await firstPageview();
    const recordingOff = () => pipeline.posthog().config.disable_session_recording;
    const states = [recordingOff()];
    for (const choice of ['granted', 'denied', 'granted', null] as const) {
      store.set(choice);
      states.push(recordingOff());
    }
    expect(states).toEqual([true, true, true, true, true]);
  });

  it('recording stays disabled for a stored grant', async () => {
    await start({ consent: consentStore('granted') });
    expect(pipeline.posthog().config.disable_session_recording).toBe(true);
  });
});

describe("when the project's remote config turns everything on", () => {
  let live: PostHogPipeline;

  beforeEach(async () => {
    // rrweb's polyfill reads window.DOMTokenList, which happy-dom lists but leaves undefined.
    vi.stubGlobal('DOMTokenList', document.createElement('div').classList.constructor);
    // The recorder bundle, so a regression that lets recording start would run it here
    // instead of failing to fetch it from the CDN.
    await import('posthog-js/dist/posthog-recorder');
    // rrweb makes an about:blank iframe for clean copies of built-ins, which happy-dom
    // refuses (and reports) unless iframe page loading is on; about:blank fetches nothing.
    Object.assign(happyDOMSettings(), {
      disableIframePageLoading: false,
      enableIframePageLoading: true,
    });
    live = createPostHogPipeline(posthog, { remoteConfig: everythingOn });
  });

  afterEach(() => {
    live.shutdown();
    Object.assign(happyDOMSettings(), iframeDefaults);
  });

  async function startLive(consent: ConsentStore) {
    await analytics.initAnalytics({ key, site: 'openstudio', consent }, live.load);
    await firstPageview(live);
    return live.posthog();
  }

  it('loads remote config as JSON without executable config.js', async () => {
    await startLive(consentStore());
    expect(live.requests().some((url) => url.includes(`/array/${key}/config`))).toBe(true);
    expect(live.scripts()).not.toContain('remote-config');
  });

  it('keeps heatmaps, recording and dead clicks off before consent', async () => {
    const sdk = await startLive(consentStore());
    const { button } = page();
    clickOn(button);
    flushHeatmaps();
    expect(live.captured('$$heatmap')).toEqual([]);
    expect(sdk.sessionRecordingStarted()).toBe(false);
    expect(sdk.deadClicksAutocapture?.isEnabled(sdk.deadClicksAutocapture)).toBe(false);
    expect(newStorage(live)).toEqual([]);
  });

  it('keeps exception capture, surveys, conversations, product tours and console logs off', async () => {
    const sdk = await startLive(consentStore('granted'));
    expect(sdk.exceptionObserver?.isEnabled).toBe(false);
    expect(sdk.deadClicksAutocapture?.isEnabled(sdk.deadClicksAutocapture)).toBe(false);
    // Each of these is a script from PostHog's CDN; none is even asked for.
    expect(
      live.scripts().filter((name) => /exception|surveys|conversations|tours|logs/.test(name)),
    ).toEqual([]);
    expect(
      live.requests().filter((url) => /surveys|conversations|product_tours|logs/.test(url)),
    ).toEqual([]);
  });

  it('never starts recording for a stored grant', async () => {
    const sdk = await startLive(consentStore('granted'));
    expect(sdk.sessionRecordingStarted()).toBe(false);
  });

  it('never starts recording after accepting', async () => {
    const store = consentStore();
    const sdk = await startLive(store);
    store.set('granted');
    expect(sdk.sessionRecordingStarted()).toBe(false);
  });

  it("doesn't patch the console for Logs, before or after Accept", async () => {
    const original = window.console.log;
    const store = consentStore();
    await startLive(store);
    expect(window.console.log).toBe(original);
    store.set('granted');
    // There is no recorder to wrap the console for replays either.
    expect(window.console.log).toBe(original);
    expect(live.scripts().filter((name) => name.includes('logs'))).toEqual([]);
    expect(live.requests().filter((url) => url.includes('logs'))).toEqual([]);
  });

  it("drops heatmap data once PostHog's consent is gone, even with listeners attached", async () => {
    const sdk = await startLive(consentStore('granted'));
    // A decline on a sibling site clears PostHog's shared consent cookie; this page's
    // store and heatmap listeners don't know yet.
    sdk.consent.reset();
    const { button } = page();
    clickOn(button);
    flushHeatmaps();
    expect(live.captured('$$heatmap')).toEqual([]);
  });

  it('stops heatmaps when a page comes back from the cache after a decline elsewhere', async () => {
    const sdk = await startLive(consentStore('granted'));
    expect(sdk.heatmaps?.isEnabled).toBe(true);
    sdk.consent.reset();
    window.dispatchEvent(restored());
    expect(sdk.heatmaps?.isEnabled).toBe(false);
  });

  it('keeps heatmaps when a page comes back from the cache still granted', async () => {
    const sdk = await startLive(consentStore('granted'));
    window.dispatchEvent(restored());
    expect(sdk.heatmaps?.isEnabled).toBe(true);
  });

  it('keeps heatmaps on only after accepting', async () => {
    const store = consentStore();
    await startLive(store);
    store.set('granted');
    const { button } = page();
    clickOn(button);
    flushHeatmaps();
    expect(live.only('$$heatmap').properties).toMatchObject({
      site: 'openstudio',
    });
  });
});
