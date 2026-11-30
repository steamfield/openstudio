/** Host-page resizing through the loader's public interface. */
import { expect, onTestFinished, test } from 'vitest';
import { loadEmbeds, MAX_EMBED_HEIGHT } from './loader';

function hosts() {
  const group = document.createElement('section');
  for (const [value, title] of [
    ['https://example.com/a', 'First chart'],
    ['https://example.com/b/', 'Second chart'],
  ]) {
    const host = document.createElement('div');
    host.dataset.openstudio = value;
    host.title = title;
    group.append(host);
  }
  document.body.append(group);
  onTestFinished(() => group.remove());
  const stop = loadEmbeds();
  onTestFinished(stop);
  const frames = [...group.querySelectorAll('iframe')];
  return { group, frames, stop };
}

function send(source: Window | null, data: unknown) {
  window.dispatchEvent(new MessageEvent('message', { source, data }));
}

test('mounts titled full-width frames at explicit index paths and a second loader preserves them', () => {
  const { group, frames } = hosts();
  expect(
    frames.map((frame) => ({
      src: frame.src,
      title: frame.title,
      width: frame.style.width,
      border: frame.style.border,
    })),
  ).toEqual([
    { src: 'https://example.com/a/index.html', title: 'First chart', width: '100%', border: '0px' },
    {
      src: 'https://example.com/b/index.html',
      title: 'Second chart',
      width: '100%',
      border: '0px',
    },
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
  ]) {
    send(first.contentWindow, data);
  }
  const stranger = document.createElement('iframe');
  document.body.append(stranger);
  onTestFinished(() => stranger.remove());
  send(stranger.contentWindow, { type: 'openstudio:height', height: 900 });
  expect(frames.map((frame) => frame.style.height)).toEqual(['420px', '10000px']);
  stop();
  send(second.contentWindow, { type: 'openstudio:height', height: 300 });
  expect(frames.map((frame) => frame.style.height)).toEqual(['420px', '10000px']);
});
