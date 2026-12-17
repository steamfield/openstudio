/** Exercises the find-data panel's two setup steps, the pasted OpenData key and the viewer tab. */

import { beforeAll, expect, it } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { changeProvider, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdChartLock } from '../test/chart-lock';
import { paste } from '../test/clipboard';
import {
  buildFindDataChart,
  DATASET,
  findDataKeys,
  OD_KEY,
  proposalAnswers,
  proposedData,
  RESULT,
  sendFindData,
} from '../test/find-data';
import { modelText, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { fakeOpenDataPopup } from '../test/opendata-connect';
import { tokenColor } from '../test/token-color';
import {
  FIND_DATA_MODEL_COPY,
  findDataPrivacyCopy,
  OPENDATA_GET_KEY_COPY,
  OPENDATA_KEY_COPY,
  OPENDATA_PASTE_COPY,
  REMEMBER_DEVICE_COPY,
  USE_DATA_COPY,
} from './assistant-copy';
import { openDataNetwork } from './find-data-panel.test-support';
import { getOpenDataKey } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

it('shows two numbered setup steps with OpenData before the model and a checked remember option', async () => {
  await findDataKeys({ openData: false, model: false });
  stubFindDataModel([]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByRole('heading', { name: 'OpenData , current step,', exact: true }))
    .toBeVisible();
  await expect
    .element(
      panel.getByRole('heading', { name: `${FIND_DATA_MODEL_COPY} , not started,`, exact: true }),
    )
    .toBeVisible();
  const steps = panel.getByRole('list').getByRole('listitem');
  expect(steps.elements().map((step) => step.textContent?.trim())).toEqual([
    '1OpenData, current step, A free OpenData account finds and queries public datasets.Connect OpenDataPaste a key insteadPaste an OpenData keyOpenData keyGet a keyRemember on this deviceOff, the key is gone when this tab closes. On, it stays in this browser, encrypted, until you forget it.Use this key',
    '2Model, not started,',
  ]);
  await expect.element(panel.getByText('1', { exact: true })).toBeVisible();
  await expect.element(panel.getByText('2', { exact: true })).toBeVisible();
  await expect
    .element(
      panel.getByRole('link', {
        name: 'Sign up for OpenData (free) to use this data',
        exact: true,
      }),
    )
    .not.toBeInTheDocument();
  await expect.element(panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true })).not.toBeVisible();
  await panel.getByRole('button', { name: 'Paste a key instead', exact: true }).click();
  await expect.element(panel.getByText(OPENDATA_PASTE_COPY, { exact: true })).toBeVisible();
  await expect
    .element(panel.getByRole('link', { name: OPENDATA_GET_KEY_COPY, exact: true }))
    .toHaveAttribute('href', 'https://tryopendata.ai/settings/api-keys?name=OpenStudio');
  await expect
    .element(panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true }))
    .toHaveAttribute('type', 'password');
  const openDataStep = steps.nth(0);
  const remember = openDataStep.getByRole('checkbox', { name: REMEMBER_DEVICE_COPY, exact: true });
  await openDataStep.getByLabelText(OPENDATA_KEY_COPY).fill(OD_KEY);
  const connect = openDataStep.getByRole('button', { name: 'Connect OpenData', exact: true });
  await expect.element(connect).toBeEnabled();
  await expect
    .poll(() => getComputedStyle(connect.element()).backgroundColor)
    .toBe(tokenColor('accent'));
  await expect.element(remember).toBeChecked();
  await openDataStep.getByText(REMEMBER_DEVICE_COPY, { exact: true }).click();
  await expect.element(remember).not.toBeChecked();
});

it('marks OpenData done after pasting its key and names both services in the privacy sentence', async () => {
  await findDataKeys({ openData: false, model: true });
  stubFindDataModel(proposalAnswers());
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const step = panel.getByRole('list').getByRole('listitem').first();
  await panel.getByRole('button', { name: 'Paste a key instead', exact: true }).click();
  await expect.element(step.getByLabelText(OPENDATA_KEY_COPY, { exact: true })).toBeVisible();
  await expect.element(step.getByText('Connected', { exact: true })).not.toBeInTheDocument();
  await panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true }).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Use this key', exact: true }).click();
  await expect
    .element(panel.getByText('OpenData and Custom endpoint connected', { exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByText(findDataPrivacyCopy('Custom endpoint'), { exact: true }))
    .toBeVisible();
  await expect.element(panel.getByRole('textbox', { name: 'Request', exact: true })).toHaveFocus();
  await sendFindData(studio);
  await expect
    .element(step.getByRole('link', { name: 'Sign up for OpenData (free) to use this data' }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('heading', { name: proposedData().proposal.title, exact: true }))
    .toBeVisible();
});

it('keeps a refused OpenData key in the field without offering Retry', async () => {
  await findDataKeys({ openData: false, model: true });
  stubFindDataModel([]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Paste a key instead', exact: true }).click();
  const key = panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true });
  await key.fill('bad-key');
  await panel.getByRole('button', { name: 'Use this key', exact: true }).click();
  await expect
    .element(
      panel.getByText('That doesn’t look like an OpenData key. It starts with od_live_.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(key).toHaveValue('bad-key');
  await expect
    .element(panel.getByRole('button', { name: 'Retry', exact: true }))
    .not.toBeInTheDocument();
});

it('shows the model setup after OpenData is connected', async () => {
  await findDataKeys({ model: false });
  stubFindDataModel([]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  const steps = panel.getByRole('list').first().getByRole('listitem');
  await expect.element(steps.nth(0).getByText('Connected', { exact: true })).toBeVisible();
  await expect
    .element(
      steps.nth(0).getByRole('link', { name: 'Sign up for OpenData (free) to use this data' }),
    )
    .not.toBeInTheDocument();
  await expect
    .element(steps.nth(1).getByRole('button', { name: 'Sign in with OpenRouter' }))
    .toBeVisible();
  await expect.element(steps.nth(1).getByText('Connect again')).not.toBeInTheDocument();
});

it('lets a connected user change provider and cancel inside step two', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  openDataNetwork();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('button', { name: USE_DATA_COPY })).toBeEnabled();
  await changeProvider(studio);
  const modelStep = panel.getByRole('list').first().getByRole('listitem').nth(1);
  await expect
    .element(modelStep.getByRole('button', { name: 'Sign in with OpenRouter' }))
    .toBeVisible();
  await modelStep.getByRole('button', { name: 'Cancel' }).click();
  await expect
    .element(panel.getByText('OpenData and Custom endpoint connected', { exact: true }))
    .toBeVisible();
});

it('explains the viewer tab without marking OpenData done', async () => {
  await findDataKeys({ openData: false });
  stubFindDataModel([]);
  openDataNetwork();
  const studio = await buildFindDataChart();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected a chart route');
  await holdChartLock(route.id, true);
  const step = studio
    .getByRole('region', { name: 'Find data steps' })
    .getByRole('listitem')
    .first();
  await expect
    .element(step.getByText('This chart is read-only in this tab.', { exact: true }))
    .toBeVisible();
  await expect.element(step.getByText('Done', { exact: true })).not.toBeInTheDocument();
});

it('connects an account that has no email address and names no account', async () => {
  await findDataKeys({ openData: false });
  stubFindDataModel([...proposalAnswers(), () => modelText('Choose a chart.')]);
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/auth/app-keys': () =>
      Response.json(
        { key: OD_KEY, email: '', expires_at: '2027-03-01T00:00:00Z' },
        { status: 201 },
      ),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await popup.reply();
  await expect
    .element(panel.getByText('OpenData and Custom endpoint connected', { exact: true }))
    .toBeVisible();
  expect(await getOpenDataKey()).toEqual({
    key: OD_KEY,
    label: `••••${OD_KEY.slice(-4)}`,
    remembered: true,
  });
});

it('a pasted key clears an earlier denied handoff outcome', async () => {
  await findDataKeys({ openData: false, model: false });
  openDataNetwork();
  const popup = fakeOpenDataPopup();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
  await popup.reply({ error: 'access_denied' });
  await expect
    .element(panel.getByText('OpenData wasn’t connected.', { exact: true }))
    .toBeVisible();
  await panel.getByRole('button', { name: 'Paste a key instead', exact: true }).click();
  await panel.getByLabelText(OPENDATA_KEY_COPY, { exact: true }).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Use this key', exact: true }).click();
  await expect.element(panel.getByText('Connected', { exact: true })).toBeVisible();
  await expect
    .element(panel.getByText('OpenData wasn’t connected.', { exact: true }))
    .not.toBeInTheDocument();
});

it('the Data step waits for the data until the author pastes their own', async () => {
  openDataNetwork();
  const studio = await buildFindDataChart();
  const finding = studio.getByRole('heading', {
    name: `Waiting for data from ${DATASET.name}`,
    exact: true,
  });
  await expect.element(finding).toBeVisible();
  await paste(document.body, 'City,Population\nChicago,2700000\nDes Moines,210000');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Replace data', exact: true })
    .click();
  await expect.element(finding).not.toBeInTheDocument();
  await expect
    .element(
      studio
        .getByRole('grid', { name: 'Data editor', exact: true })
        .getByText('Des Moines', { exact: true }),
    )
    .toBeVisible();
});
