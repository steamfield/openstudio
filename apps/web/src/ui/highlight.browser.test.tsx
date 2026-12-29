/** Syntax colors through the app's real data-search, request preview and Publish flows. */
import { beforeAll, expect, it, onTestFinished } from 'vitest';
import { sandboxUrl } from '../opendata/sandbox-link';
import {
  connectEndpoint,
  seeSentPreview,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { buildFindDataChart, findDataKeys, RESULT, sendFindData } from '../test/find-data';
import { modelText, modelTools, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { pressChoice } from '../test/refine-controls';
import { renderStudio } from '../test/studio';
import { tokenColor } from '../test/token-color';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

const CHECKED_SQL = "SELECT State FROM fred/unemployment-rate WHERE State = 'Illinois'";

/** Runs a find-data turn that checks `CHECKED_SQL`, and returns its progress step. */
async function checkedQueryStep() {
  await findDataKeys();
  stubFindDataModel([
    () =>
      modelTools([
        {
          name: 'preview_query',
          input: { sql: CHECKED_SQL, params: [], description: 'Checking Illinois rents.' },
        },
      ]),
    () => modelText('Query checked.'),
  ]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const step = studio
    .getByRole('log', { name: 'Find data progress' })
    .getByRole('listitem')
    .filter({ hasText: 'Checking Illinois rents.' });
  return { studio, step };
}

it('highlights find-data SQL keywords and strings in light and dark mode, identifiers in ink', async () => {
  const { step } = await checkedQueryStep();
  await step.getByRole('button', { name: 'Show query', exact: true }).click();
  const query = step.getByRole('region', { name: 'Query', exact: true });
  await expect.element(query).toBeVisible();
  expect(query.element().textContent).toBe(CHECKED_SQL);
  const keyword = query.getByText('SELECT', { exact: true });
  const string = query.getByText("'Illinois'", { exact: true });
  const light = tokenColor('syntax-keyword');
  expect(light).not.toBe(tokenColor('ink'));
  expect(getComputedStyle(keyword.element()).color).toBe(light);
  expect(getComputedStyle(string.element()).color).toBe(tokenColor('syntax-string'));
  // The identifier's text node inherits ink even beside highlighted keywords.
  const identifiers = document.createTreeWalker(query.element(), NodeFilter.SHOW_TEXT);
  const colors = [];
  while (identifiers.nextNode()) {
    const node = identifiers.currentNode;
    if (node.textContent?.includes('State') && node.parentElement)
      colors.push({ text: node.textContent, color: getComputedStyle(node.parentElement).color });
  }
  expect(colors).toEqual([
    { text: ' State ', color: tokenColor('ink') },
    { text: ' State ', color: tokenColor('ink') },
  ]);
  const theme = document.documentElement.getAttribute('data-theme');
  onTestFinished(() => {
    if (theme === null) document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
  });
  document.documentElement.setAttribute('data-theme', 'dark');
  expect(tokenColor('syntax-keyword')).not.toBe(light);
  expect(getComputedStyle(keyword.element()).color).toBe(tokenColor('syntax-keyword'));
  expect(getComputedStyle(string.element()).color).toBe(tokenColor('syntax-string'));
  expect(query.element().textContent).toBe(CHECKED_SQL);
});

it('a checked find-data query opens in OpenData and offers no Copy, while Sent keeps Copy', async () => {
  const { studio, step } = await checkedQueryStep();
  await step.getByRole('button', { name: 'Show query', exact: true }).click();
  const link = step.getByRole('link', { name: 'Open in OpenData', exact: true });
  await expect.element(link).toHaveAttribute('href', sandboxUrl(CHECKED_SQL));
  await expect.element(link).toHaveAttribute('target', '_blank');
  await expect.element(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect
    .element(step.getByRole('button', { name: 'Copy', exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('textbox', { name: 'Request', exact: true }).fill('Only Illinois');
  await seeSentPreview(studio);
  const sent = studio.getByRole('dialog', { name: 'What is sent to Custom endpoint', exact: true });
  await expect.element(sent.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
});

it('highlights HTML tag names in both Publish embed snippets', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const code = studio.getByRole('region', { name: 'Embed code', exact: true });
  await expect.element(code).toBeVisible();
  const responsive =
    '<div data-openstudio="https://YOUR-SITE/amazon-pulls-away-from-its-peers/" title="Amazon pulls away from its peers"></div>\n<script async src="https://YOUR-SITE/amazon-pulls-away-from-its-peers/embed.js"></script>';
  expect(code.element().textContent).toBe(responsive);
  for (const name of ['div', 'script']) {
    for (const tag of code.getByText(name, { exact: true }).elements())
      expect(getComputedStyle(tag).color).toBe(tokenColor('syntax-keyword'));
  }
  expect(getComputedStyle(code.getByText('data-openstudio', { exact: true }).element()).color).toBe(
    tokenColor('ink'),
  );
  await pressChoice(studio, 'Code', 'Iframe');
  await expect.element(code.getByText('iframe', { exact: true }).first()).toBeVisible();
  for (const tag of code.getByText('iframe', { exact: true }).elements())
    expect(getComputedStyle(tag).color).toBe(tokenColor('syntax-keyword'));
  expect(code.element().textContent).toMatch(
    /^<iframe src="https:\/\/YOUR-SITE\/amazon-pulls-away-from-its-peers\/index.html" title="Amazon pulls away from its peers" width="100%" height="\d+" style="border:0"><\/iframe>$/,
  );
});

it('highlights JSON values in the Sent request body and keeps property names in ink', async () => {
  // The endpoint is outside the app; never let the test reach a model server on this machine.
  stubFindDataModel([]);
  const studio = await renderStudio();
  await connectEndpoint(studio);
  await studio.getByRole('textbox', { name: 'Request', exact: true }).fill('Explain the data');
  await seeSentPreview(studio);
  const code = studio.getByRole('region', { name: 'Request body', exact: true });
  await expect.element(code).toBeVisible();
  const body = JSON.parse(code.element().textContent ?? '');
  expect(code.element().textContent).toBe(JSON.stringify(body, null, 2));
  expect(getComputedStyle(code.getByText('"model"', { exact: true }).element()).color).toBe(
    tokenColor('ink'),
  );
  for (const literal of code.getByText('true', { exact: true }).elements())
    expect(getComputedStyle(literal).color).toBe(tokenColor('syntax-literal'));
  expect(getComputedStyle(code.getByText('"test-model"', { exact: true }).element()).color).toBe(
    tokenColor('syntax-string'),
  );
});
