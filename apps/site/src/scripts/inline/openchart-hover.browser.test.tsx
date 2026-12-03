/**
 * The hover style the page's CSP allows by hash is exactly what OpenChart
 * writes into the charts the refine (select) and annotate (edit) demos mount.
 * If an OpenChart upgrade changes the rule, this fails, and the page would
 * otherwise log a blocked inline style.
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  type MountedVisualization,
  mountVisualization,
  sampleProject,
  specFor,
} from '../../lib/studio-demo';
import { openchartHoverStyle } from './openchart-hover';

let mounted: MountedVisualization | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  mounted?.destroy();
  host?.remove();
  mounted = null;
  host = null;
});

describe("OpenChart's inline hover style", () => {
  it.each([
    'select',
    'edit',
  ] as const)('is the allowed text in a chart in %s mode', async (mode) => {
    host = document.createElement('div');
    host.style.width = '640px';
    host.style.height = '400px';
    document.body.append(host);
    mounted = mountVisualization(host, specFor(sampleProject('line')), {
      darkMode: 'off',
      interaction: mode,
      reader: false,
    });
    await mounted.whenDrawn();

    const inline = [...host.querySelectorAll('style')].map((style) => style.textContent);
    expect(inline).toEqual([openchartHoverStyle]);
  });
});
