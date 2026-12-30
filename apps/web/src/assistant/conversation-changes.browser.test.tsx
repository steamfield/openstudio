/** Exercises change entries in the conversation: Working on the chart, Stop, change links that open the inspector and manual edits. */

import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { afterEach, expect, it, vi } from 'vitest';
import { holdChartLock } from '../test/chart-lock';
import { openedChartId } from '../test/opened-chart-id';
import { connected, held } from './conversation.test-support';
import { forgetKey } from './keys/vault';

const STOPPED = 'Stopped because you edited the chart. Nothing changed.';

afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

it('shows Working on the chart after a change without text and Stop keeps the change as an undoable reply', async () => {
  const live = held();
  const studio = await connected([
    () => sseResponse(title.exchanges[0].events.map(({ frame }) => frame)),
    live.response,
  ]);
  await studio.request.fill('Set a title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent('Set a titleSet the title to “Assistant title”Working on the chartRound 2');
  await expect
    .element(studio.getByRole('status', { name: 'Working on the chart', exact: true }))
    .toHaveTextContent('Working on the chart');
  await studio.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect
    .element(studio.log)
    .toHaveTextContent(
      'Set a titleChanged 1 setting.Set the title to “Assistant title”Stopped. 1 change was applied.UndoEdit requestTry againUndo and try again',
    );
  await expect.element(studio.request).toHaveFocus();
  await studio.log.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .element(
      studio.getByRole('button', {
        name: 'Amazon pulls away from its peers, document menu',
        exact: true,
      }),
    )
    .toBeVisible();
});

it('a title change link opens Annotate on the changed Title field', async () => {
  const studio = await connected(
    title.exchanges.map((exchange) => () => sseResponse(exchange.events.map(({ frame }) => frame))),
  );
  await studio.request.fill('Set a title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const link = studio.log.getByRole('button', {
    name: 'Set the title to “Assistant title”',
    exact: true,
  });
  await expect.element(link).toBeVisible();
  // The running reply already showed Annotate; start from another tab, so the link has to open it.
  await studio.getByRole('tab', { name: 'Refine', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Annotate', exact: true }))
    .toHaveAttribute('aria-selected', 'false');
  await link.click();
  await expect
    .element(studio.getByRole('tab', { name: 'Annotate', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(studio.getByRole('textbox', { name: 'Title', exact: true }))
    .toHaveValue('Assistant title');
});

it('an axis change link opens Refine, marks only its section, reopens it, and Undo clears the mark', async () => {
  const axisCall = title.exchanges[0].events.map(({ frame }) => {
    if (!frame.startsWith('data: {')) return frame;
    const chunk = JSON.parse(frame.slice(6));
    const call = chunk.choices?.[0]?.delta?.tool_calls?.[0];
    if (call) {
      call.function.name = 'axis_setTitle';
      call.function.arguments = JSON.stringify({ axis: 'y', title: 'Income' });
    }
    return `data: ${JSON.stringify(chunk)}\n\n`;
  });
  const studio = await connected([
    () => sseResponse(axisCall),
    () => sseResponse(title.exchanges[1].events.map(({ frame }) => frame)),
  ]);
  // One chain on purpose: reopening and Undo act on the section mark the link press left.
  await studio.request.fill('Name the axis');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.log.getByRole('list', { name: 'What changed', exact: true }).last())
    .toHaveTextContent('Set the vertical axis title to “Income”');
  // Start from another tab, so the link has to open Refine.
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Refine', exact: true }))
    .toHaveAttribute('aria-selected', 'false');
  await studio.log
    .getByRole('button', { name: 'Set the vertical axis title to “Income”', exact: true })
    .click();
  await expect
    .element(studio.getByRole('tab', { name: 'Refine', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(
      studio
        .getByRole('heading', { name: 'Vertical axis Clear the mark', exact: true })
        .getByRole('button', { name: 'Clear the mark', exact: true }),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Clear the mark', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: /^Vertical axis/ }))
    .toHaveAttribute('aria-expanded', 'true');
  await expect
    .element(
      studio
        .getByRole('heading', { name: /^Horizontal axis/ })
        .getByRole('button', { name: 'Clear the mark' }),
    )
    .not.toBeInTheDocument();
  await expect
    .element(
      studio.log.getByRole('button', {
        name: 'Set the vertical axis title to “Income”',
        exact: true,
      }),
    )
    .toHaveAttribute('aria-current', 'true');
  await expect
    .poll(
      () =>
        getComputedStyle(
          studio.log
            .getByRole('button', { name: 'Set the vertical axis title to “Income”', exact: true })
            .element(),
        ).fontWeight,
    )
    .toBe('600');
  await studio.getByRole('button', { name: /^Vertical axis/ }).click();
  await studio.log
    .getByRole('button', { name: 'Set the vertical axis title to “Income”', exact: true })
    .click();
  await expect
    .element(studio.getByRole('button', { name: /^Vertical axis/ }))
    .toHaveAttribute('aria-expanded', 'true');
  await studio.log.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Clear the mark', exact: true }))
    .not.toBeInTheDocument();
});

it('says when another tab takes the chart during a reply', async () => {
  const studio = await connected([held().response]);
  await studio.request.fill('Wait');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await holdChartLock(openedChartId(), true);
  await expect.element(studio.request).toBeDisabled();
  await expect
    .element(studio.log)
    .toHaveTextContent('WaitStopped because another tab took over the chart. Nothing changed.');
});

it('a manual inspector edit stops a reply without taking focus out of that field', async () => {
  const live = held();
  const studio = await connected([live.response]);
  await studio.request.fill('Wait');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.element(studio.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  const titleField = studio.getByRole('textbox', { name: 'Title', exact: true });
  await titleField.fill('Manual title');
  await expect.element(studio.log).toHaveTextContent(`Wait${STOPPED}Edit requestTry again`);
  await expect.element(titleField).toHaveFocus();
});

it('a Sorting change marks only the Sorting section', async () => {
  const label = 'Sort the columns by name, Z to A';
  const frames = title.exchanges[0].events.map(({ frame }) => {
    if (!frame.startsWith('data: {')) return frame;
    const chunk = JSON.parse(frame.slice(6));
    const call = chunk.choices?.[0]?.delta?.tool_calls?.[0];
    if (call) {
      call.function.name = 'sorting_setOrder';
      call.function.arguments = JSON.stringify({ axis: 'x', by: 'name', descending: true });
    }
    return `data: ${JSON.stringify(chunk)}\n\n`;
  });
  // Sorting needs categories, which the column refine project has and the default sample lacks.
  const studio = await connected(
    [
      () => sseResponse(frames),
      () => sseResponse(title.exchanges[1].events.map(({ frame }) => frame)),
    ],
    chartProject('column', {
      refine: 0,
      table: dataTable(
        [
          { company: 'Acme', revenue: 20 },
          { company: 'Beta', revenue: 30 },
        ],
        { roles: { labels: ['company'], values: ['revenue'] } },
      ),
    }),
  );
  await studio.request.fill('Sorting');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  const changes = studio.log.getByRole('list', { name: 'What changed', exact: true });
  await expect.element(changes).toHaveTextContent(label);
  await changes.getByRole('button', { name: label, exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Clear the mark', exact: true }))
    .toBeVisible();
  await expect
    .element(
      studio
        .getByRole('heading', { name: 'Sorting Clear the mark', exact: true })
        .getByRole('button', { name: 'Clear the mark', exact: true }),
    )
    .toBeVisible();
  await expect
    .element(changes.getByRole('button', { name: label, exact: true }))
    .toHaveAttribute('aria-current', 'true');
});
