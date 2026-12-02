// Boundary: the built editor and a real server process, with an MCP SDK client in this test process.
import { expect, test } from './support/local';
import { connectMcp } from './support/mcp';
import { openEditor } from './support/shell';
import { expectChartTitle } from './support/tabs';

test('an agent creates and changes the chart open in the editor', async ({ page, local }) => {
  await openEditor(page);
  await expectChartTitle(page, 'Amazon pulls away from its peers');
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved');
  const client = await connectMcp(local.origin);
  try {
    const created = await client.callTool({ name: 'create_chart', arguments: {
      csv: 'year,value\n2022,10\n2023,20', title: 'New agent chart', image: false,
    } });
    expect(created.isError).not.toBe(true);
    await expectChartTitle(page, 'New agent chart');
    await expect.poll(async () => {
      const result = await client.callTool({ name: 'list_charts', arguments: {} });
      return result.content.some((block) => block.type === 'text' &&
        /New agent chart.*\(open in the editor\)/.test(block.text));
    }).toBe(true);
    const section = page.getByRole('complementary', { name: 'Inspector' })
      .getByRole('heading', { name: /^Vertical axis/ });
    const button = section.getByRole('button');
    if (await button.getAttribute('aria-expanded') === 'true') await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await page.getByRole('tab', { name: 'Annotate', exact: true }).click();
    await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
    const changed = await client.callTool({ name: 'change_chart', arguments: {
      operations: [
        { name: 'text.set', input: { key: 'title', text: 'Changed by agent' } },
        { name: 'axis.setTitle', input: { axis: 'y', title: 'Amount' } },
      ], image: false,
    } });
    expect(changed.isError).not.toBe(true);
    await expectChartTitle(page, 'Changed by agent');
    await expect(page.getByRole('tab', { name: 'Refine', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveAccessibleDescription('2 changes (Playwright)');
  } finally {
    await client.close();
  }
});
