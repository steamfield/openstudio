/** Host-page resizing through the loader's public interface. */
import { expect, onTestFinished, test, vi } from 'vitest';
import { loadEmbeds, MAX_EMBED_HEIGHT } from './loader';

function hosts() {
  const group = document.createElement('section');
  // The responsive snippet's div shape, using same-origin folders without network requests.
  group.innerHTML =
    '<div data-openstudio="a" title="First chart"></div><div data-openstudio="/b/" title="Second chart"></div>';
  document.body.append(group);
  onTestFinished(() => group.remove());
  const stop = loadEmbeds();
  onTestFinished(stop);
  const frames = [...group.querySelectorAll('iframe')];
  // Keep these source-resolution assertions separate from navigating the frames.
  const sources = frames.map((frame) => frame.src);
  for (const frame of frames) frame.removeAttribute('src');
  return { group, frames, stop, sources };
}

function send(source: Window | null, data: unknown) {
  window.dispatchEvent(new MessageEvent('message', { source, data }));
}

test('mounts the responsive snippet with its title and resolves relative folder paths only once', () => {
  const { group, frames, sources } = hosts();
  expect(sources).toEqual([
    new URL('a/index.html', document.baseURI).href,
    new URL('/b/index.html', document.baseURI).href,
  ]);
  expect(
    frames.map((frame) => ({
      title: frame.title,
      width: frame.style.width,
      border: frame.style.border,
    })),
  ).toEqual([
    { title: 'First chart', width: '100%', border: '0px' },
    { title: 'Second chart', width: '100%', border: '0px' },
  ]);
  const stop = loadEmbeds();
  onTestFinished(stop);
  expect([...group.querySelectorAll('iframe')]).toEqual(frames);
  expect([...group.children].map((host) => host.hasAttribute('data-openstudio-ready'))).toEqual([
    true,
    true,
  ]);
  send(frames[0].contentWindow, { type: 'openstudio:height', height: 430 });
  expect(frames.map((frame) => frame.style.height)).toEqual(['430px', '']);
});

test.each(['', '   ', '/chart#details'])(
  'refuses folder value %j with one named error and leaves its host untouched',
  (value) => {
    const host = document.createElement('div');
    host.dataset.openstudio = value;
    host.title = 'Unavailable chart';
    document.body.append(host);
    onTestFinished(() => host.remove());
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => log.mockRestore());
    onTestFinished(loadEmbeds());
    expect(host.outerHTML).toBe(`<div data-openstudio="${value}" title="Unavailable chart"></div>`);
    expect(log.mock.calls).toEqual([
      [`OpenStudio embed: invalid folder URL ${JSON.stringify(value)}.`, expect.any(Error)],
    ]);
  },
);

test('accepts only finite positive bounded heights from the matching frame and cleanup stops resizing', () => {
  const { frames, stop } = hosts();
  const [first, second] = frames;
  send(first.contentWindow, { type: 'openstudio:height', height: 420 });
  send(second.contentWindow, { type: 'openstudio:height', height: MAX_EMBED_HEIGHT });
  expect(frames.map((frame) => frame.style.height)).toEqual(['420px', '10000px']);
  for (const data of [
    null,
    'bad',
    { type: 'unknown', height: 700 },
    ...[Infinity, NaN, 0, -1, MAX_EMBED_HEIGHT + 1, '700'].map((height) => ({
      type: 'openstudio:height',
      height,
    })),
  ])
    send(first.contentWindow, data);
  const stranger = document.createElement('iframe');
  document.body.append(stranger);
  onTestFinished(() => stranger.remove());
  send(stranger.contentWindow, { type: 'openstudio:height', height: 900 });
  expect(frames.map((frame) => frame.style.height)).toEqual(['420px', '10000px']);
  stop();
  send(second.contentWindow, { type: 'openstudio:height', height: 300 });
  expect(frames.map((frame) => frame.style.height)).toEqual(['420px', '10000px']);
});

test('forwards known query flags and discards unknown parameters', () => {
  const host = document.createElement('div');
  host.dataset.openstudio = '/chart?plain&transparent&dark=1&static&unknown=value';
  document.body.append(host);
  onTestFinished(() => host.remove());
  onTestFinished(loadEmbeds());
  const frame = host.querySelector('iframe');
  expect(frame?.src).toBe(
    new URL('/chart/index.html?plain=&transparent=&dark=1&static=', document.baseURI).href,
  );
  frame?.removeAttribute('src');
});
