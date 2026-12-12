/**
 * From the worktree root (build + both viewports + both videos):
 * bun run --cwd apps/site build && bunx playwright test -c apps/site/playwright.baseline.config.ts
 *
 * LANDING_BASELINE_DIR overrides the PNG/inventory directory. LANDING_BASELINE_VIDEO
 * overrides the desktop video path; set it to "off" to skip both videos.
 * LANDING_BASELINE_PHONE_VIDEO overrides the phone video path. PORT_E2E is shared
 * with the site's normal preview server. No product modules or Vitest helpers run here.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Browser, expect, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';
import ts from 'typescript';
import { test } from '../test';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const destination = resolve(
  process.env.LANDING_BASELINE_DIR ?? join(root, 'plans/27-docs-and-demos/baseline'),
);
const videoPath =
  process.env.LANDING_BASELINE_VIDEO ??
  '/private/tmp/claude-501/s/281821523121/scratchpad/baseline/landing-played.webm';

const phoneVideoPath =
  process.env.LANDING_BASELINE_PHONE_VIDEO ??
  (videoPath === 'off'
    ? 'off'
    : '/private/tmp/claude-501/s/281821523121/scratchpad/baseline/landing-played-phone.webm');

const islands = [
  {
    name: 'hero-desk',
    component: 'HeroDesk',
    section: 'top',
    settles: 4,
    mobileStop: 1,
    caption: 'Grouped column',
  },
  {
    name: 'data',
    component: 'DataDemo',
    section: 'data',
    settles: 8,
    mobileStop: 2,
    caption: 'Conservatives',
  },
  {
    name: 'refine',
    component: 'RefineDemo',
    section: 'refine',
    settles: 5,
    mobileStop: 3,
    caption: 'Title',
  },
  {
    name: 'annotate',
    component: 'AnnotateDemo',
    section: 'annotate',
    settles: 5,
    mobileStop: 2,
    caption: 'Highlight Amazon',
  },
  {
    name: 'tables',
    component: 'TablesDemo',
    section: 'tables',
    settles: 0,
    mobileStop: 2,
    caption: 'Search',
  },
  {
    name: 'publish',
    component: 'PublishFrame',
    section: 'publish',
    settles: 0,
    mobileStop: 2,
    caption: 'Tablet',
  },
  {
    name: 'themes',
    component: 'ThemesCarousel',
    section: 'themes',
    settles: 0,
    mobileStop: 0,
    caption: '',
  },
  {
    name: 'agents',
    component: 'AgentsDemo',
    section: 'agents',
    settles: 0,
    mobileStop: 0,
    caption: '',
  },
] as const;
type Island = (typeof islands)[number];

declare global {
  interface Window {
    landingCapture?: { section: string; step: number; armed: boolean };
    landingAgentMid?: boolean;
  }
}

/**
 * Observe the real player's settle deadline being cancelled, then press its
 * public Pause control before the next step. This also covers DataDemo, which
 * has no Undo control. A 5000ms timeout is DEFAULT_TIMING.settleTimeoutMs on both
 * builds. Counts below fail closed if that implementation or the scripts change.
 * This instruments browser timers only; it does not replace a product handler.
 */
async function watchSettles(page: Page, island: Island, mobile = false) {
  await page.addInitScript(
    ({ section, stop }) => {
      const nativeSet = window.setTimeout.bind(window);
      const nativeClear = window.clearTimeout.bind(window);
      const deadlines = new Set<number>();
      const capture = { section, step: 0, armed: true };
      window.landingCapture = capture;
      window.setTimeout = ((handler: TimerHandler, ms?: number, ...args: unknown[]) => {
        const timer = nativeSet(handler, ms, ...args);
        if (capture.armed && ms === 5000) deadlines.add(timer);
        return timer;
      }) as typeof window.setTimeout;
      window.clearTimeout = ((timer?: number) => {
        nativeClear(timer);
        if (timer === undefined || !deadlines.delete(timer)) return;
        capture.step += 1;
        if (stop && capture.step !== stop) return;
        document
          .getElementById(capture.section)
          ?.querySelector<HTMLButtonElement>('button[aria-label="Pause demo"]')
          ?.click();
      }) as typeof window.clearTimeout;
    },
    { section: island.section, stop: mobile ? island.mobileStop : 0 },
  );
}

async function center(island: Locator, behavior: 'instant' | 'smooth' = 'instant') {
  await island.evaluate(
    (element, behavior) => element.scrollIntoView({ block: 'center', behavior }),
    behavior,
  );
}

async function fonts(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

/** Load every declared font before island JS can measure a chart. */
async function loadForCapture(page: Page) {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  const components = islands.map(({ component }) => component).join('|');
  await page.route(new RegExp(`/(${components})\\.[^/]+\\.js(?:\\?|$)`), async (route) => {
    await ready;
    await route.continue();
  });
  try {
    await page.goto('/', { waitUntil: 'commit' });
    await page.locator('h1').waitFor();
    await page.waitForFunction(() => document.readyState !== 'loading' && document.fonts.size > 0);
    await page.evaluate(async () => {
      await Promise.all([...document.fonts].map((face) => face.load()));
      await document.fonts.ready;
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  } finally {
    release();
  }
  await page.waitForLoadState('load');
}

/** Playback uses the landing's real pace and observable completion conditions. */
async function until(_page: Page, condition: () => Promise<boolean>, description: string) {
  await expect.poll(condition, { message: description, timeout: 120_000 }).toBe(true);
}

async function picture(section: Locator, file: string, viewport = false) {
  await fonts(section.page());
  // OpenChart's frame-driven transitions are not exposed by getAnimations().
  await expect
    .poll(() =>
      section.evaluate((element) => element.querySelector('svg.oc-transitioning') !== null),
    )
    .toBe(false);
  if (!viewport)
    await section.evaluate((element) =>
      window.scrollTo({
        top: Math.floor(element.getBoundingClientRect().top + scrollY),
        left: 0,
        behavior: 'instant',
      }),
    );
  await section.page().mouse.move(0, 0);
  await section.evaluate(async (element) => {
    const transitions = element
      .getAnimations({ subtree: true })
      .filter(
        (animation) => animation instanceof CSSTransition && animation.playState === 'running',
      );
    const results = await Promise.allSettled(transitions.map((animation) => animation.finished));
    for (const result of results) {
      if (
        result.status === 'rejected' &&
        !(result.reason instanceof DOMException && result.reason.name === 'AbortError')
      )
        throw result.reason;
    }
  });
  // Wait for pixels to settle too: the chart's draw notification can precede
  // the end of its transition. Keep Playwright's original PNG bytes.
  let previous: Buffer | undefined;
  let previousPixels: string | undefined;
  let same = 0;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    // Element screenshots repeatedly re-center oversized mobile sections. At a
    // fractional device scale that scroll oscillates by a pixel. A document
    // clip captures the same section without changing the scroll position.
    const clip = await section.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const x = Math.floor(box.left + scrollX),
        y = Math.floor(box.top + scrollY);
      return {
        x,
        y,
        width: Math.ceil(box.right + scrollX) - x,
        height: Math.ceil(box.bottom + scrollY) - y,
      };
    });
    const png = await section.page().screenshot({
      ...(viewport ? {} : { fullPage: true, clip }),
      animations: 'allow',
      caret: 'hide',
    });
    const decoded = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixels = createHash('sha256')
      .update(`${decoded.info.width}x${decoded.info.height}:`)
      .update(decoded.data)
      .digest('hex');
    same = pixels === previousPixels ? same + 1 : 0;
    if (same === 1) {
      await writeFile(join(destination, file), png);
      return;
    }
    if (attempt === 59 && previous) {
      await writeFile(test.info().outputPath(`unstable-before-${file}`), previous);
      await writeFile(test.info().outputPath(`unstable-after-${file}`), png);
    }
    previous = png;
    previousPixels = pixels;
  }
  throw new Error(`Pixels did not settle for ${file}`);
}

/** Compact phone demos watch the whole island; data and tables watch the stage. */
async function focusStage(
  page: Page,
  island: Island,
  mobile: boolean,
  behavior: 'instant' | 'smooth' = 'instant',
) {
  const section = page.locator(`section#${island.section}`);
  const root = page
    .locator(`astro-island[component-export="${island.component}"] > :is(div, section)`)
    .first();
  await center(root, behavior);
  await expect(
    page.locator(`astro-island[component-export="${island.component}"]`),
  ).not.toHaveAttribute('ssr', '');
  if (mobile && (island.name === 'data' || island.name === 'tables')) {
    const bar = section.getByRole('group', { name: 'Demo controls', exact: true });
    await bar.waitFor();
    await bar.evaluate((element, behavior) => {
      const stage = element.parentElement;
      if (!stage) throw new Error('Demo playbar has no chart stage');
      window.scrollTo({
        top: scrollY + stage.getBoundingClientRect().top - 400,
        behavior,
      });
    }, behavior);
  } else if (island.name === 'agents') {
    await center(section.locator('[data-sf-agent-demo]:not([data-static])'));
  }
}

/** Stop the agent session at its first completed import, through its own Pause. */
async function watchAgentMid(page: Page) {
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const section = document.getElementById('agents');
      const stage = section?.querySelector('[data-part="stage"]');
      const pause = section?.querySelector<HTMLButtonElement>('button[data-control="play"]');
      if (
        !stage?.textContent?.includes('Undo: Use OpenData data') ||
        pause?.textContent?.trim() !== 'Pause'
      )
        return;
      observer.disconnect();
      pause.click();
      window.landingAgentMid = true;
    });
    observer.observe(document, { childList: true, subtree: true, characterData: true });
  });
}

/** Pause synchronously at the named theme, before another dwell can begin. */
async function themeStop(section: Locator, sequence: string[]) {
  await section.evaluate(
    (element, sequence) =>
      new Promise<void>((resolve, reject) => {
        let next = 0;
        const observer = new MutationObserver(() => {
          if (element.querySelector('button[aria-pressed="true"]')?.textContent !== sequence[next])
            return;
          next += 1;
          if (next !== sequence.length) return;
          element
            .querySelector<HTMLButtonElement>('button[aria-label="Pause the themes"]')
            ?.click();
          observer.disconnect();
          clearTimeout(deadline);
          resolve();
        });
        const deadline = setTimeout(() => {
          observer.disconnect();
          reject(new Error(`Themes did not reach ${sequence.join(', ')}`));
        }, 30_000);
        observer.observe(element, {
          attributes: true,
          subtree: true,
          attributeFilter: ['aria-pressed'],
        });
      }),
    sequence,
  );
  await expect(section.getByRole('button', { name: 'Play the themes', exact: true })).toBeVisible();
}

async function themesEnd(page: Page, section: Locator, mid = false) {
  await section.getByRole('button', { name: 'Pause the themes', exact: true }).waitFor();
  await page.mouse.move(0, 0);
  if (mid) {
    await themeStop(section, ['Quarterly']);
    await picture(section, 'themes-step-1-mobile.png', true);
    await section.getByRole('button', { name: 'Play the themes', exact: true }).click();
    await themeStop(section, ['Loud', 'Broadsheet']);
  } else await themeStop(section, ['Quarterly', 'Loud', 'Broadsheet']);
  await expect(section.getByRole('button', { name: 'Broadsheet', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
}

async function routeExternal(context: Awaited<ReturnType<Browser['newContext']>>) {
  await context.route('https://api.github.com/**', (route) =>
    route.fulfill({
      json: { stargazers_count: 0 },
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
  await context.route(/^https:\/\/[a-z.-]+\.posthog\.com\//, (route) =>
    route.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } }),
  );
}

async function capture(
  browser: Browser,
  options: Parameters<Browser['newContext']>[0],
  mobile: boolean,
) {
  const viewport = mobile ? 'mobile' : 'desktop';
  // Retire old pre-Play mobile frames when re-running into an existing directory.
  if (mobile)
    for (const island of islands)
      await rm(join(destination, `${island.name}-step-0-mobile.png`), { force: true });
  for (const island of islands) {
    console.log(`${viewport}: ${island.name}`);
    const stillContext = await browser.newContext({
      ...options,
      reducedMotion: 'reduce',
      javaScriptEnabled: false,
    });
    const still = await stillContext.newPage();
    await still.goto('/');
    const stillSection = still.locator(`section#${island.section}`);
    await center(stillSection);
    await picture(stillSection, `${island.name}-still-${viewport}.png`);
    await stillContext.close();

    const context = await browser.newContext({ ...options, reducedMotion: 'reduce' });
    await routeExternal(context);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    if ((!mobile && island.settles) || (mobile && island.mobileStop))
      await watchSettles(page, island, mobile);
    if (mobile && island.name === 'agents') await watchAgentMid(page);
    await loadForCapture(page);
    const section = page.locator(`section#${island.section}`);
    await focusStage(page, island, mobile);
    await fonts(page);
    if (island.name === 'themes') await themesEnd(page, section, mobile);
    else {
      const replay = section.getByRole('button', {
        name: island.name === 'agents' ? 'Replay' : 'Replay demo',
        exact: true,
      });
      const play = section.getByRole('button', {
        name: island.name === 'agents' ? 'Play' : 'Play demo',
        exact: true,
      });
      if (mobile) {
        if (island.mobileStop) {
          await until(
            page,
            () => page.evaluate((n) => window.landingCapture?.step === n, island.mobileStop),
            `${island.name} mobile settle`,
          );
          if (island.name === 'publish') {
            await expect(play).toBeVisible();
            await expect(section.getByRole('radio', { name: 'Tablet', exact: true })).toBeChecked();
            await expect(section.getByText(/^Tablet, \d+ px wide$/)).toBeVisible();
          } else {
            const bar = section.getByRole('group', { name: 'Demo controls', exact: true });
            await expect(bar.getByRole('button', { name: 'Play demo', exact: true })).toBeVisible();
            await expect(bar.getByText(island.caption, { exact: true })).toBeVisible();
          }
          await expect(
            section.getByRole('img', { name: 'Demo pointer', includeHidden: true }),
          ).toHaveCount(1);
          await picture(section, `${island.name}-step-1-mobile.png`, true);
          await page.evaluate(() => {
            if (window.landingCapture) window.landingCapture.armed = false;
          });
          await play.click({ force: true });
          await focusStage(page, island, mobile);
        } else {
          await until(
            page,
            async () => {
              await center(section.locator('[data-sf-agent-demo]:not([data-static])'));
              return page.evaluate(() => window.landingAgentMid === true);
            },
            'agents mobile import',
          );
          await expect(play).toBeVisible();
          await section.getByRole('grid', { name: /^Table:/ }).waitFor();
          await picture(section, 'agents-step-1-mobile.png', true);
          await play.click({ force: true });
        }
      } else if (island.settles) {
        for (let step = 1; step <= island.settles; step += 1) {
          await until(
            page,
            () => page.evaluate((n) => window.landingCapture?.step === n, step),
            `${island.name} settle ${step}`,
          );
          await picture(section, `${island.name}-step-${step}-${viewport}.png`);
          await focusStage(page, island, mobile);
          if (await play.isVisible()) await play.click({ force: true });
        }
        await page.evaluate(() => {
          if (window.landingCapture) window.landingCapture.armed = false;
        });
      }
      await until(
        page,
        async () => {
          if (island.name === 'agents')
            await center(section.locator('[data-sf-agent-demo]:not([data-static])'));
          return replay.isVisible();
        },
        `${island.name} Replay`,
      );
    }
    await picture(section, `${island.name}-end-${viewport}.png`);
    expect(errors, `${island.name} browser errors`).toEqual([]);
    await context.close();
  }
}

/** Continuous playback at each project's actual device settings. */
async function record(
  browser: Browser,
  options: Parameters<Browser['newContext']>[0],
  mobile: boolean,
) {
  const path = mobile ? phoneVideoPath : videoPath;
  if (path === 'off') return;
  const size = options?.viewport ?? { width: 1280, height: 800 };
  if (!size) throw new Error('Recording needs a project viewport');
  await mkdir(dirname(path), { recursive: true });
  const context = await browser.newContext({
    ...options,
    reducedMotion: 'no-preference',
    recordVideo: { dir: dirname(path), size },
  });
  await routeExternal(context);
  const page = await context.newPage();
  await page.goto('/');
  await fonts(page);
  for (const island of islands) {
    const section = page.locator(`section#${island.section}`);
    await focusStage(page, island, mobile, 'smooth');
    if (island.name === 'themes') await themesEnd(page, section);
    else
      await until(
        page,
        async () => {
          if (island.name === 'agents')
            await center(section.locator('[data-sf-agent-demo]:not([data-static])'));
          return section
            .getByRole('button', {
              name: island.name === 'agents' ? 'Replay' : 'Replay demo',
              exact: true,
            })
            .isVisible();
        },
        `${island.name} recorded autoplay`,
      );
  }
  await page
    .getByRole('contentinfo')
    .evaluate((element) => element.scrollIntoView({ behavior: 'smooth' }));
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          Math.abs(scrollY + innerHeight - document.documentElement.scrollHeight),
        ),
      { timeout: 5000 },
    )
    .toBeLessThan(2);
  const video = page.video();
  await context.close();
  if (!video) throw new Error('Playwright did not record a video');
  await video.saveAs(path);
  const original = await video.path();
  if (original !== path) await rm(original);
}

/** Literal expect call sites per declaration; shared helper calls are listed separately. */
async function inventory() {
  const lines = [
    '# Browser test inventory',
    '',
    'Generated by `landing-baseline.ts` using the TypeScript parser. Counts are literal `expect(...)`, `expect.element(...)` and `expect.poll(...)` call sites inside each test callback, not runtime assertion totals. Parameterized declarations retain their template name. Shared helper assertions are listed separately; calls to helpers and `describeDemo` are not expanded.',
    '',
  ];
  for (const directory of ['components/landing', 'demo']) {
    const sourceRoot = join(root, 'apps/site/src', directory);
    if (!existsSync(sourceRoot)) continue;
    const files = (await readdir(sourceRoot, { recursive: true }))
      .filter((file) => file.endsWith('.browser.test.tsx'))
      .sort();
    for (const file of files) {
      const path = join(sourceRoot, file);
      const source = ts.createSourceFile(
        path,
        await readFile(path, 'utf8'),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      );
      const rows: string[] = [];
      let all = 0;
      let inTests = 0;
      const count = (node: ts.Node, file = source): number => {
        let total = 0;
        const visit = (child: ts.Node) => {
          if (
            ts.isCallExpression(child) &&
            /^expect(?:\.(?:element|poll|soft))?$/.test(
              child.expression.getText(file).replace(/\s+/g, ''),
            )
          )
            total += 1;
          ts.forEachChild(child, visit);
        };
        visit(node);
        return total;
      };
      const visit = (node: ts.Node) => {
        if (
          ts.isCallExpression(node) &&
          /^(?:it|test)(?:\.each\([\s\S]*\))?$/.test(node.expression.getText(source))
        ) {
          const [name, callback] = node.arguments;
          if (
            name &&
            callback &&
            (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))
          ) {
            const assertions = count(callback);
            inTests += assertions;
            rows.push(
              `| ${name.getText(source).replaceAll('|', '\\|').replaceAll('\n', ' ')} | ${assertions} |`,
            );
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
      all = count(source);
      lines.push(
        `## apps/site/src/${directory}/${file}`,
        '',
        '| Test declaration | expect call sites |',
        '| --- | ---: |',
        ...rows,
        '',
        `Shared helpers / outside test callbacks: ${all - inTests}. Total in file: ${all}.`,
        '',
      );
      if (source.text.includes('describeDemo(')) {
        const helperPath = join(root, 'apps/site/src/demo/test/describe-demo.ts');
        const helper = ts.createSourceFile(
          helperPath,
          await readFile(helperPath, 'utf8'),
          ts.ScriptTarget.Latest,
          true,
        );
        const landing =
          directory === 'components/landing' ||
          file === 'test/fixture/landing-harness.browser.test.tsx';
        lines.push(
          'Tests registered by `demo/test/describe-demo.ts` (counts inside the shared callback; helper assertions remain outside these counts):',
          '',
          '| Test name | expect call sites |',
          '| --- | ---: |',
        );
        const visitContract = (node: ts.Node) => {
          if (ts.isCallExpression(node) && node.expression.getText(helper) === 'it') {
            const [name, callback] = node.arguments;
            if (name && callback) {
              const text = name.getText(helper).slice(1, -1);
              const applicable = !landing || !/^case (3|8|9|10):/.test(text);
              if (applicable) {
                const names = text.startsWith('case 3:')
                  ? [0, 1, 2, 3, 4].map((index) => text.replace(/\$\{index\}/, String(index)))
                  : text.startsWith('case 6:')
                    ? ['key', 'click'].map((takeover) => text.replace(/\$\{takeover\}/, takeover))
                    : [text];
                for (const label of names) lines.push(`| ${label} | ${count(callback, helper)} |`);
              }
            }
          }
          ts.forEachChild(node, visitContract);
        };
        visitContract(helper);
        lines.push('');
      }
    }
  }
  await writeFile(join(destination, 'test-inventory.md'), `${lines.join('\n')}\n`);
}

test('capture landing baseline (built-page visual artifact, outside the gate)', async ({
  browser,
  baseURL,
}, info) => {
  await mkdir(destination, { recursive: true });
  const mobile = info.project.name === 'mobile';
  const {
    browserName: _browserName,
    defaultBrowserType: _defaultBrowserType,
    ...device
  } = info.project.use;
  await capture(browser, { ...device, baseURL }, mobile);
  if (!mobile) {
    await inventory();
  }
  await record(browser, { ...device, baseURL }, mobile);
});
