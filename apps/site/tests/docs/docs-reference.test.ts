// Acceptance tests over dist/ for the two Reference lists generated from core: the
// operations page and the chart types page, in HTML and in their Markdown exports.
// Every docs page's title, export, search entry and links are checked in
// build.test-support.ts's DOC_PAGES (tests/build/). `bun run build` runs these after `astro build`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { CHART_TYPE_METADATA, GALLERY_GROUPS } from '@openstudio/core/chart-types/metadata';
import { operations } from '@openstudio/core/operations/registry';
import { Window } from 'happy-dom';
import { afterAll, describe, expect, it } from 'vitest';
import { site } from '../../src/config';
import {
  NOT_OPEN_TO_AGENTS,
  operationCountSentence,
  partsMarkdown,
  textParts,
} from '../../src/lib/studio-operations';

const read = (path: string) => readFileSync(join('dist', path), 'utf8');
const window = new Window();
afterAll(() => window.happyDOM.close());

const text = (element: Element | null) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
const prose = (id: string) =>
  (
    new window.DOMParser().parseFromString(
      read(`docs/${id}/index.html`),
      'text/html',
    ) as unknown as Document
  ).querySelector('article .docs-prose');

const tools = new Map(assistantTools().map((tool) => [tool.operation as string, tool]));
const names = Object.keys(operations);
/** `text` as a reader sees it once rendered: backticks gone. */
const shown = (value: string) => value.replaceAll('`', '');
/** The engine's address as the export writes links: absolute, as the URL parser normalizes it. */
const engineHref = new URL(site.openchartUrl).href;
/** `text` as the export writes it: code kept, each "OpenChart" linked to the configured site. */
const exported = (value: string) => partsMarkdown(textParts(value), engineHref);

/** The export's `### \`name\`` sections, each as its lines up to the next one. */
function exportSections(markdown: string): [string, string[]][] {
  return markdown
    .split(/^### /m)
    .slice(1)
    .map((section) => {
      const [heading = '', ...lines] = section.split('\n');
      return [heading.replaceAll('`', ''), lines];
    });
}

describe('the operations page', () => {
  it('lists every registered operation in registry order, with what list_operations tells a model', () => {
    const list = prose('operations/list');
    const headings = [...(list?.querySelectorAll('h3[id^="op-"]') ?? [])];
    expect(text(headings[0]?.previousElementSibling ?? null)).toBe(
      operationCountSentence(names.length, tools.size),
    );
    expect(headings.map((heading) => [text(heading), text(heading.nextElementSibling)])).toEqual(
      names.map((name) => [name, shown(tools.get(name)?.description ?? NOT_OPEN_TO_AGENTS)]),
    );
    const engineLinks = [...(list?.querySelectorAll('a') ?? [])].filter(
      (link) => link.textContent === 'OpenChart',
    );
    expect(engineLinks.length).toBeGreaterThan(0);
    expect(engineLinks.map((link) => link.getAttribute('href'))).toEqual(
      engineLinks.map(() => site.openchartUrl),
    );
  });

  it('shows each agent operation its input schema exactly as list_operations sends it', () => {
    const schemas = [...(prose('operations/list')?.querySelectorAll('details pre') ?? [])].map(
      (pre) => JSON.parse(pre.textContent ?? ''),
    );
    expect(schemas).toEqual(assistantTools().map((tool) => tool.input));
  });

  it('exports the list to Markdown with each description, field table and schema', () => {
    const markdown = read('docs/operations/list.md');
    expect(markdown).toContain(`\n${operationCountSentence(names.length, tools.size)}\n`);
    const sections = exportSections(markdown).map(([name, lines]) => {
      const fieldRows = lines.filter((line) => /^\| `/.test(line));
      const schema = /^Input schema:\n\n```json\n([\s\S]*?)\n```$/m.exec(lines.join('\n'))?.[1];
      return {
        name,
        description: lines[1],
        fields: fieldRows.map((row) => /^\| `([^`]+)`/.exec(row)?.[1]),
        schema: schema === undefined ? undefined : JSON.parse(schema),
      };
    });
    expect(sections).toEqual(
      names.map((name) => {
        const tool = tools.get(name);
        return {
          name,
          description: exported(tool?.description ?? NOT_OPEN_TO_AGENTS),
          fields: Object.keys(tool?.input.properties ?? {}),
          schema: tool?.input,
        };
      }),
    );
    // Checked apart from textParts, which builds the expected descriptions above.
    expect(markdown).toContain(`Show the [OpenChart](${engineHref}) attribution`);
  });
});

describe('the chart types page', () => {
  const gallery = GALLERY_GROUPS.map(({ name, types }) => ({
    name,
    types: types.map((id) => {
      const meta = CHART_TYPE_METADATA.find((entry) => entry.id === id);
      return { name: meta?.name, id, roles: meta?.roles.map((role) => role.label) ?? [] };
    }),
  }));
  const typeCount = gallery.reduce((count, group) => count + group.types.length, 0);
  const countSentence = `The editor's gallery has ${typeCount} chart types in ${gallery.length} groups, listed here in gallery order.`;
  /** A Columns cell reduced to the role labels it names, in order. */
  const roleLabels = (cell: string) =>
    [...cell.matchAll(/(?:^|, )([A-Z][A-Za-z ]*?) \(/g)].map((match) => match[1]);

  it("lists core's gallery groups and types in gallery order, with each type's column pickers", () => {
    const list = prose('chart-types/list');
    const groups = [...(list?.querySelectorAll('h3') ?? [])].map((heading) => ({
      name: text(heading),
      types: [...(heading.nextElementSibling?.querySelectorAll('tbody tr') ?? [])].map((row) => {
        const [name, id, , columns] = [...row.querySelectorAll('td')].map(text);
        return { name, id, roles: roleLabels(columns ?? '') };
      }),
    }));
    expect(text(list?.querySelector('h3')?.previousElementSibling ?? null)).toBe(countSentence);
    expect(groups).toEqual(gallery);
  });

  it('exports the same groups, types and column pickers to Markdown', () => {
    const markdown = read('docs/chart-types/list.md');
    expect(markdown).toContain(`\n${countSentence}\n`);
    const groups = exportSections(markdown).map(([name, lines]) => ({
      name,
      types: lines
        .filter((line) => /^\| [^-]/.test(line) && !line.startsWith('| Type |'))
        .map((line) => {
          const [typeName, id, , columns] = line
            .split(' | ')
            .map((cell) => cell.replace(/^\| |`| \|$/g, ''));
          return { name: typeName, id, roles: roleLabels(columns ?? '') };
        }),
    }));
    expect(groups).toEqual(gallery);
  });

  // The page's Markdown links can't read config.ts, so this pins them to site.openchartUrl.
  it("links out only to the engine's site at the configured address", () => {
    const external = [...(prose('chart-types/list')?.querySelectorAll('a[href]') ?? [])]
      .map((link) => link.getAttribute('href') ?? '')
      .filter((href) => !href.startsWith('/') && !href.startsWith('#'));
    expect(external).toEqual([site.openchartUrl, `${site.openchartUrl}/docs/`]);
  });
});
