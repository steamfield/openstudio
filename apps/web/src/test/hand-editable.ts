/** Runs assistant calls through the real editor and verifies their editable destination. */
import { TOOL_SPECS } from '@openstudio/core/assistant/tool-specs/index';
import { editorAssistantTools } from '@openstudio/core/assistant/tools';
import type { OperationCall, OperationName } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { afterEach, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { forgetKey } from '../assistant/keys/vault';
import { type ChangeSection, changeSection } from '../editor/change-section';
import { connectEndpoint, recordedReply } from './assistant';
import { afterChange } from './hand-editable-after';
import { beforeChange } from './hand-editable-before';
import { type Check, SECOND_PASS } from './hand-editable-checks';
import { seed } from './hand-editable-seeds';
import { stubCustomModel } from './network/models';
import { renderStudio } from './studio';
import { sectionHead } from './visualize-step';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const SECTION_TITLES: Partial<Record<ChangeSection, string>> = {
  annotations: 'Annotations',
  tooltips: 'Tooltips',
  text: 'Text',
  table: 'Table columns & reading',
  'table-columns': 'Columns',
  map: 'Map data & appearance',
  geography: 'Geography',
  match: 'Match',
  theme: 'Theme',
  appearance: 'Appearance',
  output: 'Output',
  footer: 'Footer',
  'small-multiples': 'Small multiples',
  colors: 'Colors',
  labels: 'Labels',
  bars: 'Bars',
  lines: 'Lines',
  areas: 'Areas',
  sorting: 'Sorting',
  legend: 'Legend',
};

function sectionTitle(call: OperationCall, project: StudioProject) {
  const section = changeSection(call.name, project.spec)?.section;
  if (section === 'table-column') return 'Rate';
  if (section === 'axes') {
    const input = call.input;
    return input && typeof input === 'object' && 'axis' in input && input.axis === 'x'
      ? 'Horizontal axis'
      : 'Vertical axis';
  }
  return section ? SECTION_TITLES[section] : undefined;
}

async function collapseDestination(studio: Studio, call: OperationCall, project: StudioProject) {
  const destination = changeSection(call.name, project.spec);
  const title = sectionTitle(call, project);
  if (!title || destination?.route?.name !== 'visualize') return;
  const names = {
    refine: 'Refine',
    annotate: 'Annotate',
    layout: 'Layout',
    'chart-type': 'Chart type',
  };
  await studio.getByRole('tab', { name: names[destination.route.tab], exact: true }).click();
  if (destination.section === 'table-column')
    await studio
      .getByRole('grid', { name: 'Columns', exact: true })
      .getByRole('button', { name: 'Rate', exact: true })
      .click();
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const head = sectionHead(studio, new RegExp(`^${escaped}(?: |$)`));
  if (head.element().getAttribute('aria-expanded') === 'true') await head.click();
  await expect.element(head).toHaveAttribute('aria-expanded', 'false');
}

async function reply(operation: OperationName) {
  const project = seed(operation);
  const input = TOOL_SPECS[operation]?.examples.accepted[0];
  if (!input) throw new Error(`Missing accepted example for ${operation}.`);
  const call = { name: operation, input };
  stubCustomModel(recordedReply(call));
  const studio = await renderStudio({ project, viewport: { width: 1440, height: 900 } });
  await beforeChange(studio, operation);
  await collapseDestination(studio, call, project);
  await connectEndpoint(studio);
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await request.fill('Make the change');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  // A new series color fixes the other series' colors in dark mode, so the author approves it.
  if (operation === 'colors.setSeriesColor')
    await studio.getByRole('button', { name: 'Apply', exact: true }).click();
  const change = studio
    .getByRole('list', { name: 'What changed', exact: true })
    .getByRole('button');
  await expect.element(change).toBeVisible();
  await change.click();
  return { studio, change, hasSection: Boolean(changeSection(operation, project.spec)?.section) };
}

function controlFor(studio: Pick<Studio, 'getByRole' | 'getByText'>, check: Check) {
  if (check.role === 'text') return studio.getByText(check.name, { exact: true });
  if (check.role === 'absent') return studio.getByRole('button', { name: check.name, exact: true });
  const scope = check.scope
    ? studio.getByRole(check.scope.role, { name: check.scope.name, exact: true })
    : studio;
  return scope.getByRole(check.role, { name: check.name, exact: true });
}

async function checkControl(studio: Studio, check: Check) {
  const control = controlFor(studio, check);
  if (check.role === 'absent') return expect.element(control).not.toBeInTheDocument();
  await expect.element(control).toBeVisible();
  if (check.role === 'text' || check.role === 'button') return;
  if (check.role === 'row') return expect.element(control).toHaveAttribute('aria-selected', 'true');
  if (typeof check.value === 'boolean') {
    if (check.value) await expect.element(control).toBeChecked();
    else await expect.element(control).not.toBeChecked();
  } else await expect.element(control).toHaveValue(check.value);
}

async function checkMark(studio: Studio, checks: Check[]) {
  const clear = studio.getByRole('button', { name: 'Clear the mark', exact: true });
  await expect.element(clear).toHaveLength(1);
  const first = checks[0];
  const heading = studio
    .getByRole('heading')
    .filter({ has: page.getByRole('button', { name: 'Clear the mark', exact: true }) });
  await expect.element(clear).toBeVisible();
  await expect.element(heading.getByRole('button')).toHaveLength(2);
  // A marked head hides its summary, so the heading's text is the section title alone.
  const title = heading.element().textContent?.trim();
  if (!title) throw new Error('The marked section has no heading.');
  const trigger = heading.getByRole('button', { name: title, exact: true });
  await expect.element(trigger).toHaveAttribute('aria-expanded', 'true');
  const section = studio.getByRole('group', { name: title, exact: true });
  const scope = first?.scope;
  const sameSection =
    scope?.role === 'group' &&
    (typeof scope.name === 'string' ? scope.name === title : scope.name.test(title));
  const control =
    first && first.role !== 'absent'
      ? controlFor(section, { ...first, scope: sameSection ? undefined : first.scope })
      : section.getByRole('grid', { name: 'Columns', exact: true });
  await expect.element(control).toBeVisible();
  await expect.element(trigger).toHaveAttribute('aria-controls', section.element().id);
}

/**
 * Registers one real-browser case per operation in a destination control table. Rows in
 * `SECOND_PASS` also press the change again from another Visualize tab and re-check.
 */
export function describeHandEditable(checks: Partial<Record<OperationName, Check[]>>) {
  afterEach(async () => {
    await forgetKey('custom');
  });
  test.each(editorAssistantTools().filter(({ operation }) => Object.hasOwn(checks, operation)))(
    '$operation',
    async ({ operation }) => {
      const expected = checks[operation];
      if (!expected) throw new Error(`No control specified for ${operation}.`);
      const { studio, change, hasSection } = await reply(operation);
      await afterChange(studio, operation);
      for (const check of expected) await checkControl(studio, check);
      if (hasSection) await checkMark(studio, expected);
      if (operation === 'sequence.edit') {
        await studio.getByRole('button', { name: 'Edit steps', exact: true }).click();
        const dialog = studio.getByRole('dialog', { name: 'Sequence steps' });
        await expect.element(dialog.getByText('7.5–8.5 s', { exact: true })).toBeVisible();
        await dialog.getByRole('button', { name: 'Undo', exact: true }).click();
        await expect.element(dialog.getByText('7–8 s', { exact: true })).toBeVisible();
        await dialog.getByRole('button', { name: 'Done', exact: true }).click();
      }
      if (!SECOND_PASS.has(operation)) return;
      await studio.getByRole('link', { name: 'Visualize', exact: true }).click();
      const tab = studio.getByRole('tab', { name: 'Layout', exact: true });
      await expect.element(tab).toBeVisible();
      const other = tab.element().getAttribute('aria-selected') === 'true' ? 'Annotate' : 'Layout';
      await studio.getByRole('tab', { name: other, exact: true }).click();
      await change.click();
      for (const check of expected) await checkControl(studio, check);
      if (hasSection) await checkMark(studio, expected);
    },
  );
}
