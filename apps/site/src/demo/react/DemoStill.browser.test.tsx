import { chartProject } from '@openstudio/core/test/generate/charts';
import { within } from '@testing-library/dom';
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';
import { DataDemo } from '../../components/landing/data/DataDemo';
import { HeroDesk } from '../../components/landing/desk/HeroDesk';
import { PublishFrame } from '../../components/landing/publish/PublishFrame';
import { RefineDemo } from '../../components/landing/refine/RefineDemo';
import { TablesDemo } from '../../components/landing/tables/TablesDemo';
import { DemoStill, type DemoStillProps, demoStills, type StillSize } from '..';

it('preserves all five existing fallback blocks and keeps alt text only on their stills', () => {
  const children = (
    <svg role="img" aria-label="Revenue chart">
      <title>Revenue chart</title>
    </svg>
  );
  const variants: { variant: DemoStillProps['variant']; island: ReactNode }[] = [
    { variant: 'desk', island: <HeroDesk>{children}</HeroDesk> },
    { variant: 'data', island: <DataDemo>{children}</DataDemo> },
    { variant: 'demo', island: <RefineDemo>{children}</RefineDemo> },
    { variant: 'demo', island: <TablesDemo>{children}</TablesDemo> },
    {
      variant: 'publish',
      island: (
        <PublishFrame
          project={chartProject('range')}
          widths={[{ id: 'desktop', label: 'Desktop', width: 880, height: 400 }]}
          groupLabel="Preview width"
          frameLabel="Chart preview"
          resizeLabel="Custom width"
          customLabel="Custom"
        >
          {children}
        </PublishFrame>
      ),
    },
  ];
  for (const { variant, island } of variants) {
    const existing = document.createElement('div');
    existing.innerHTML = renderToString(island);
    const originals = within(existing).getAllByRole('img', { name: 'Revenue chart' });
    const replacement = document.createElement('div');
    replacement.innerHTML = renderToString(
      <DemoStill variant={variant} state={variant === 'desk' ? 'end' : undefined}>
        {children}
      </DemoStill>,
    );
    const wrapper = replacement.firstElementChild?.outerHTML;
    expect(originals.map((image) => image.parentElement?.outerHTML)).toEqual(
      variant === 'publish'
        ? ['wide', 'phone'].map((size) =>
            wrapper?.replace(
              'class="publish-fallback"',
              `class="publish-fallback publish-fallback-${size}"`,
            ),
          )
        : [wrapper],
    );
    expect(
      within(replacement)
        .getAllByRole('img')
        .map((image) => image.getAttribute('aria-label')),
    ).toEqual(['Revenue chart']);
  }
});
it('selects a chapter still without adding sizing styles or another image role', () => {
  const removedProps: Record<Extract<keyof DemoStillProps, 'render' | 'alt' | 'sizes'>, never> = {};
  expect(removedProps).toEqual({});
  const dimensions: StillSize[] = demoStills();
  expect(dimensions).toEqual([
    { id: 'narrow', width: 335, height: undefined },
    { id: 'wide', width: 880, height: undefined },
  ]);
  const root = document.createElement('div');
  root.innerHTML = renderToString(
    <DemoStill
      stills={{
        0: <svg role="img" aria-label="First" />,
        2: <svg role="img" aria-label="Third" />,
      }}
      chapterIndex={2}
    />,
  );
  expect(root.innerHTML).toBe(
    '<div class="demo-fallback"><svg role="img" aria-label="Third"></svg></div>',
  );
});

it('adds placement classes to the fallback itself without changing its children', () => {
  const host = document.createElement('div');
  host.innerHTML = renderToString(
    <DemoStill variant="publish" className="publish-fallback-phone">
      <svg role="img" aria-label="Phone chart" />
    </DemoStill>,
  );
  expect(within(host).getByRole('img', { name: 'Phone chart' }).parentElement?.outerHTML).toBe(
    '<div class="publish-fallback publish-fallback-phone"><svg role="img" aria-label="Phone chart"></svg></div>',
  );
});
