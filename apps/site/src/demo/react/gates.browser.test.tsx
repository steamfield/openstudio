import { useRef } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it, onTestFinished, vi } from 'vitest';
import { cdp, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { useMotionGate } from './use-motion-gate';
import { useStage } from './use-stage';

function MotionGate() {
  return <output aria-label="Motion gate">{JSON.stringify(useMotionGate())}</output>;
}

function StageGate() {
  const ref = useRef<HTMLDivElement>(null);
  const stage = useStage(ref);
  return (
    <>
      <div ref={ref} style={{ height: 100 }}>
        <output aria-label="Stage gate">{JSON.stringify(stage)}</output>
      </div>
      <div style={{ height: 3000 }} />
      <button type="button">Below stage</button>
    </>
  );
}

it('keeps server motion off, then follows the hydrated reader’s motion preference', async () => {
  expect(renderToString(<MotionGate />)).toBe(
    '<output aria-label="Motion gate">{&quot;hydrated&quot;:false,&quot;motion&quot;:false}</output>',
  );
  onTestFinished(async () => {
    await cdp().send('Emulation.setEmulatedMedia', { features: [] });
  });
  await cdp().send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  });
  const screen = await render(<MotionGate />);
  const gate = screen.getByRole('status', { name: 'Motion gate' });
  await expect.element(gate).toHaveTextContent('{"hydrated":true,"motion":true}');
  await cdp().send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  await expect.element(gate).toHaveTextContent('{"hydrated":true,"motion":false}');
});

it('reports the stage entering, leaving and returning while holding for a hidden tab', async () => {
  await page.viewport(1280, 900);
  const screen = await render(<StageGate />);
  const gate = screen.getByRole('status', { name: 'Stage gate' });
  await expect.element(gate).toHaveTextContent('{"ready":true,"offscreen":false,"hidden":false}');
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  onTestFinished(() => visibility.mockRestore());
  document.dispatchEvent(new Event('visibilitychange'));
  await expect.element(gate).toHaveTextContent('{"ready":true,"offscreen":false,"hidden":true}');
  visibility.mockReturnValue('visible');
  document.dispatchEvent(new Event('visibilitychange'));
  screen.getByRole('button', { name: 'Below stage' }).element().scrollIntoView();
  await expect.element(gate).toHaveTextContent('{"ready":true,"offscreen":true,"hidden":false}');
  window.scrollTo(0, 0);
  await expect.element(gate).toHaveTextContent('{"ready":true,"offscreen":false,"hidden":false}');
});
