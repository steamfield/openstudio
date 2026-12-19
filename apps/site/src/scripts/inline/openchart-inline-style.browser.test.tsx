/**
 * The page's CSP hashes no OpenChart style, so the charts the refine (select)
 * and annotate (edit) demos mount must write none inline: the hover rule comes
 * from OpenChart's stylesheet (tryopendata/openchart#169). If an OpenChart
 * upgrade writes a style element again, this fails, and the page would
 * otherwise log a blocked inline style.
 */
import { chartProject } from '@openstudio/core/test/generate/charts';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { type MountedVisualization, mountVisualization, specFor } from '../../lib/studio-demo';

let mounted: MountedVisualization | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  mounted?.destroy();
  host?.remove();
  mounted = null;
  host = null;
});

describe('an editable OpenChart chart', () => {
  it.each(['select', 'edit'] as const)(
    'writes no inline style element in %s mode',
    async (mode) => {
      host = document.createElement('div');
      host.style.width = '640px';
      host.style.height = '400px';
      document.body.append(host);
      mounted = mountVisualization(host, specFor(chartProject('line')), {
        darkMode: 'off',
        interaction: mode,
        reader: false,
      });
      await mounted.whenDrawn();

      await expect.element(page.getByRole('img', { name: /^Line chart showing/ })).toBeVisible();
      expect([...host.querySelectorAll('style')].map((style) => style.textContent)).toEqual([]);
    },
  );
});
