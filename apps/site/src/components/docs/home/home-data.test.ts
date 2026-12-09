/** The docs home's area row and the links of the steps beside its lead chart. */
import { describe, expect, it } from 'vitest';
import { AREA_AUDIENCE, areaOf } from '../../../lib/docs';
import type { DocPage } from '../../../lib/docs-types';
import { LEAD_STEPS } from './home-copy';
import { areaSummaries, DocsHomeError, stepLinks } from './home-data';

function page(id: string, fields: Partial<DocPage> = {}): DocPage {
  const section = id.split('/')[0] ?? '';
  return {
    id,
    area: areaOf(section),
    section,
    title: `Title of ${id}`,
    description: `About ${id}`,
    order: 1,
    source: 'site-mdx',
    ...fields,
  };
}

describe('areaSummaries', () => {
  it('gives each area with pages once, in docsAreas order, with its page count and audience', () => {
    const pages = [
      page('chart-types/list'),
      page('self-hosting/docker'),
      page('get-started/make-your-first-chart'),
      page('add-data/paste-a-table'),
      page('agents/connect-an-agent'),
      page('operations/list'),
      page('share/export-an-image'),
    ];
    expect(areaSummaries(pages)).toEqual([
      {
        id: 'use',
        label: 'Use OpenStudio',
        count: 3,
        audience: AREA_AUDIENCE.use,
        href: '#area-use',
      },
      {
        id: 'run',
        label: 'Run OpenStudio',
        count: 2,
        audience: AREA_AUDIENCE.run,
        href: '#area-run',
      },
      {
        id: 'reference',
        label: 'Reference',
        count: 2,
        audience: AREA_AUDIENCE.reference,
        href: '#area-reference',
      },
    ]);
  });

  it('leaves out an area with no pages', () => {
    expect(areaSummaries([page('get-started/introduction'), page('operations/list')])).toEqual([
      expect.objectContaining({ id: 'use', count: 1 }),
      expect.objectContaining({ id: 'reference', count: 1 }),
    ]);
  });
});

describe('stepLinks', () => {
  it('links each step to its page by the sidebar label, or the title when there is none', () => {
    const steps = [
      { text: 'Paste it.', page: 'add-data/paste-a-table' },
      { text: 'Save it.', page: 'project-format/studio-json' },
    ];
    const pages = [
      page('add-data/paste-a-table', { title: 'Paste a table' }),
      page('project-format/studio-json', {
        title: 'Project format',
        sidebarLabel: 'The .studio.json file',
      }),
    ];
    expect(stepLinks(pages, steps)).toEqual([
      {
        text: 'Paste it.',
        link: {
          id: 'add-data/paste-a-table',
          label: 'Paste a table',
          href: '/docs/add-data/paste-a-table/',
        },
      },
      {
        text: 'Save it.',
        link: {
          id: 'project-format/studio-json',
          label: 'The .studio.json file',
          href: '/docs/project-format/studio-json/',
        },
      },
    ]);
  });

  it('fails the build naming the id when a step names a page that does not exist', () => {
    const steps = [{ text: 'Export it.', page: 'share/export-a-gif' }];
    expect(() => stepLinks([page('share/export-an-image')], steps)).toThrow(DocsHomeError);
    expect(() => stepLinks([page('share/export-an-image')], steps)).toThrow(
      /"share\/export-a-gif".*LEAD_STEPS/,
    );
  });

  it('finds every page the home copy names among the published docs', () => {
    const published = LEAD_STEPS.map((step) => page(step.page));
    expect(stepLinks(published, LEAD_STEPS).map((step) => step.link.id)).toEqual([
      'add-data/paste-a-table',
      'make-the-chart/choose-a-chart-type',
      'make-the-chart/notes-and-text',
      'make-the-chart/highlight-and-color',
      'share/export-an-image',
    ]);
  });
});
