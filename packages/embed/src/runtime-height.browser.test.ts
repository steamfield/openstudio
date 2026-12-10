import '@opendata-ai/openchart-vanilla/styles.css';
import { embedDocument } from '@openstudio/core/embed-document';
import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { choroplethProject } from '@openstudio/core/test/fixtures/map-geographies';
import { expect, onTestFinished, test } from 'vitest';
import { startEmbed } from './runtime';

async function mount(project: StudioProject) {
  const host = document.createElement('div');
  host.id = 'openstudio-embed';
  host.style.width = '640px';
  const script = document.createElement('script');
  script.id = 'openstudio-chart';
  script.type = 'application/json';
  script.textContent = JSON.stringify(embedDocument(project, { runtime: 'test', width: 640 }));
  document.body.append(host, script);
  const margin = document.body.style.margin;
  const stop = await startEmbed();
  onTestFinished(() => {
    stop();
    host.remove();
    script.remove();
    document.body.style.margin = margin;
  });
  return host;
}

for (const [kind, project] of [
  ['chart', newProject({ ...revenueSpec, animation: false, chromeLayout: 'subtract' })],
  ['map', choroplethProject()],
] as const) {
  test(`an embedded ${kind} keeps its saved height as its width reflows`, async () => {
    const set = applyOperation(
      project,
      { name: 'layout.setHeight', input: { height: 600 } },
      {
        now: () => 0,
        newId: () => 'height-test',
      },
    );
    if (!set.ok) throw new Error(set.message);
    const host = await mount(set.project);
    expect({
      width: host.querySelector('svg')?.getBoundingClientRect().width,
      height: host.getBoundingClientRect().height,
    }).toEqual({ width: 640, height: 600 });
    for (const width of [320, 640]) {
      host.style.width = `${width}px`;
      await expect
        .poll(() => {
          const svg = host.querySelector('svg');
          return svg
            ? {
                width: svg.getBoundingClientRect().width,
                height: host.getBoundingClientRect().height,
              }
            : null;
        })
        .toEqual({ width, height: 600 });
    }
  });
}
