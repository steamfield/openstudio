/** Inline embed document builders and the `boot` helper shared by the embed runtime tests. */
import type { EmbedDocument } from '@openstudio/core/embed-document';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { onTestFinished } from 'vitest';
import { type HeightMessage, startEmbed } from './runtime';

export function inline(
  spec: EmbedDocument['spec'] = revenueSpec,
  darkMode: EmbedDocument['darkMode'] = 'off',
  getTheData = false,
) {
  const host = document.createElement('div');
  host.id = 'openstudio-embed';
  host.style.width = '640px';
  const fallback = document.createElement('img');
  fallback.alt = 'The chart fallback';
  fallback.width = 640;
  fallback.height = 397;
  fallback.style.display = 'block';
  host.append(fallback);
  const script = document.createElement('script');
  script.id = 'openstudio-chart';
  script.type = 'application/json';
  const chart: EmbedDocument = {
    format: 'openstudio-embed',
    version: 1,
    runtime: 'test',
    title: 'Revenue',
    alt: fallback.alt,
    spec: { ...spec, animation: spec.animation ?? false },
    darkMode,
    width: 640,
    getTheData,
  };
  script.textContent = JSON.stringify(chart);
  document.body.append(host, script);
  const margin = document.body.style.margin;
  onTestFinished(() => {
    host.remove();
    script.remove();
    document.body.style.margin = margin;
  });
  return { host, script, fallback };
}

export async function boot() {
  const stop = await startEmbed();
  onTestFinished(stop);
  return stop;
}

export function heights() {
  const messages: HeightMessage[] = [];
  const receive = (event: MessageEvent) => {
    if (event.data?.type === 'openstudio:height') messages.push(event.data);
  };
  window.parent.addEventListener('message', receive);
  onTestFinished(() => window.parent.removeEventListener('message', receive));
  return messages;
}

export const places = {
  type: 'map',
  geo: {
    features: {
      type: 'Topology',
      objects: {
        places: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'Polygon', id: 'A', properties: { name: 'Alpha' }, arcs: [[0]] },
            { type: 'Polygon', id: 'B', properties: { name: 'Beta' }, arcs: [[1]] },
          ],
        },
      },
      arcs: [
        [
          [0, 0],
          [0, 10],
          [10, 10],
          [10, 0],
          [0, 0],
        ],
        [
          [20, 0],
          [20, 10],
          [30, 10],
          [30, 0],
          [20, 0],
        ],
      ],
    },
    objectKey: 'places',
  },
  data: [
    { id: 'A', rate: 2 },
    { id: 'B', rate: 4 },
  ],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'rate', type: 'quantitative' },
  },
} satisfies EmbedDocument['spec'];
