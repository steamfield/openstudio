/** Exercises the find-data setup step's expiry, rejected keys, primary action, model reset and success message. */

import { beforeAll, beforeEach, expect, it, onTestFinished } from 'vitest';
import { OPENDATA_EXPIRED_COPY } from '../opendata/copy';
import {
  changeProvider,
  forgetProvider,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { paste } from '../test/clipboard';
import {
  buildFindDataChart,
  findDataKeys,
  OD_KEY,
  proposalAnswers,
  RESULT,
  sendFindData,
} from '../test/find-data';
import { modelText, stubFindDataModel } from '../test/network/models';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';
import { CONNECT_EMAIL, connectedResponse, fakeOpenDataPopup } from '../test/opendata-connect';
import { tokenColor } from '../test/token-color';
import { OPENDATA_KEY_COPY, USE_DATA_COPY } from './assistant-copy';
import { openDataNetwork as network } from './find-data-panel.test-support';
import { forgetKey } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

beforeEach(async () => {
  await forgetKey('openrouter');
  onTestFinished(() => forgetKey('openrouter'));
});

it('shows expiry outside the paste disclosure and clears it after reconnecting', async () => {
  await findDataKeys();
  stubFindDataModel([proposalAnswers()[0], ...proposalAnswers()]);
  let expired = true;
  stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () =>
      expired
        ? Response.json({ detail: 'Expired key' }, { status: 401 })
        : Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('alert')).toHaveTextContent(OPENDATA_EXPIRED_COPY);
  await expect.element(panel.getByLabelText(OPENDATA_KEY_COPY)).not.toBeVisible();
  await expect
    .element(panel.getByText('OpenData and Custom endpoint connected', { exact: true }))
    .not.toBeInTheDocument();
  await panel.getByRole('button', { name: 'Paste a key instead' }).click();
  expect(
    panel
      .getByText(OPENDATA_EXPIRED_COPY, { exact: true })
      .elements()
      .map((item) => item.textContent),
  ).toEqual([OPENDATA_EXPIRED_COPY]);
  expired = false;
  await panel.getByLabelText(OPENDATA_KEY_COPY).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Use this key' }).click();
  await sendFindData(studio);
  await expect.element(panel.getByRole('button', { name: USE_DATA_COPY })).toBeEnabled();
  await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
});

it('clears a rejected pasted key before showing model setup', async () => {
  await findDataKeys({ openData: false, model: false });
  network();
  const studio = await buildFindDataChart();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await panel.getByRole('button', { name: 'Paste a key instead' }).click();
  await panel.getByLabelText(OPENDATA_KEY_COPY).fill('bad-key');
  await panel.getByRole('button', { name: 'Use this key' }).click();
  await expect
    .element(panel.getByRole('alert'))
    .toHaveTextContent('That doesn’t look like an OpenData key. It starts with od_live_.');
  await expect
    .element(panel.getByLabelText(OPENDATA_KEY_COPY))
    .toHaveAttribute('aria-invalid', 'true');
  await panel.getByLabelText(OPENDATA_KEY_COPY).fill(OD_KEY);
  await panel.getByRole('button', { name: 'Use this key' }).click();
  await expect
    .element(panel.getByRole('button', { name: 'Sign in with OpenRouter' }))
    .toBeVisible();
  await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
});

it.each(['plan', 'no-data', 'expired-revision'] as const)(
  'setup owns the primary action: %s',
  async (kind) => {
    const hasProposal = kind !== 'no-data';
    await findDataKeys({ openData: hasProposal });
    stubFindDataModel(hasProposal ? [...proposalAnswers(), proposalAnswers()[0]] : []);
    let expired = false;
    stubOpenData({
      '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
      '/v1/query': () =>
        expired
          ? Response.json({ detail: 'Expired key' }, { status: 401 })
          : Response.json({ ...RESULT, row_count: RESULT.rowCount }),
    });
    const studio = await buildFindDataChart();
    if (hasProposal) await sendFindData(studio);
    const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
    const action = panel.getByRole('button', {
      name: hasProposal ? USE_DATA_COPY : 'Connect OpenData',
      exact: true,
    });
    await expect.element(action).toBeEnabled();
    await expect
      .poll(() => getComputedStyle(action.element()).backgroundColor)
      .toBe(tokenColor('accent'));
    if (kind === 'expired-revision') {
      expired = true;
      await panel.getByRole('textbox', { name: 'Request' }).fill('Only show 2025');
      await panel.getByRole('button', { name: 'Send', exact: true }).click();
      await expect.element(panel.getByRole('alert')).toHaveTextContent(OPENDATA_EXPIRED_COPY);
      const connect = panel.getByRole('button', { name: 'Connect OpenData', exact: true });
      await expect.element(connect).toBeEnabled();
      await expect
        .poll(() => getComputedStyle(connect.element()).backgroundColor)
        .toBe(tokenColor('accent'));
      await expect
        .poll(() => getComputedStyle(action.element()).backgroundColor)
        .not.toBe(tokenColor('accent'));
      await expect.element(action).toBeDisabled();
      await expect.element(panel.getByRole('textbox', { name: 'Request' })).toBeDisabled();
      return;
    }
    await changeProvider(studio);
    await expect
      .element(panel.getByRole('button', { name: 'Sign in with OpenRouter' }))
      .toBeVisible();
    expect(
      getComputedStyle(panel.getByRole('button', { name: 'Sign in with OpenRouter' }).element())
        .backgroundColor,
    ).toBe(tokenColor('accent'));
    await expect
      .poll(() => getComputedStyle(action.element()).backgroundColor)
      .not.toBe(tokenColor('accent'));
    if (hasProposal) {
      await expect.element(action).toBeDisabled();
      await expect.element(panel.getByRole('textbox', { name: 'Request' })).not.toBeInTheDocument();
    }
    await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect.element(action).toBeEnabled();
    await expect
      .poll(() => getComputedStyle(action.element()).backgroundColor)
      .toBe(tokenColor('accent'));
  },
);

it('forgetting the model reopens step two while keeping the data plan', async () => {
  await findDataKeys();
  stubFindDataModel(proposalAnswers());
  network();
  const studio = await buildFindDataChart();
  await sendFindData(studio);
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('button', { name: USE_DATA_COPY })).toBeEnabled();
  await forgetProvider(studio);
  await expect
    .element(panel.getByRole('button', { name: 'Sign in with OpenRouter' }))
    .toBeVisible();
  await expect.element(panel.getByRole('region', { name: 'Data plan' })).toBeVisible();
  await expect.element(panel.getByText('Connected', { exact: true })).toBeVisible();
});

it.each(['use', 'paste'] as const)(
  'retires the OpenData success message after %s ends find-data',
  async (ending) => {
    await findDataKeys({ openData: false });
    stubFindDataModel([...proposalAnswers(), () => modelText('Choose a chart.')]);
    stubOpenData({
      '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
      '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
      '/v1/auth/app-keys': connectedResponse,
    });
    const popup = fakeOpenDataPopup();
    const studio = await buildFindDataChart();
    const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
    await expect.element(panel.getByRole('region', { name: 'Find data steps' })).toBeVisible();
    await panel.getByRole('button', { name: 'Connect OpenData', exact: true }).click();
    await popup.reply();
    await sendFindData(studio);
    const success = panel.getByText('OpenData and Custom endpoint connected', { exact: true });
    await expect.element(success).toBeVisible();
    await panel.getByRole('button', { name: 'Provider, key and cost', exact: true }).click();
    await expect
      .element(
        studio
          .getByRole('dialog', { name: 'Provider, key and cost' })
          .getByText(`Connected as ${CONNECT_EMAIL}`, { exact: true }),
      )
      .toBeVisible();
    await studio.userEvent.keyboard('{Escape}');
    if (ending === 'use') await panel.getByRole('button', { name: USE_DATA_COPY }).click();
    else {
      await expect.element(panel.getByRole('button', { name: USE_DATA_COPY })).toBeEnabled();
      await paste(document.body, 'City,Population\nChicago,2700000\nDes Moines,210000');
      await studio
        .getByRole('dialog', { name: 'Start with your data' })
        .getByRole('button', { name: 'Replace data', exact: true })
        .click();
    }
    await expect.element(panel.getByRole('region', { name: 'Data plan' })).not.toBeInTheDocument();
    await expect
      .element(panel.getByRole('textbox', { name: 'Request', exact: true }))
      .toBeVisible();
    await expect
      .element(panel.getByRole('region', { name: 'Find data steps' }))
      .not.toBeInTheDocument();
    await expect
      .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
      .not.toBeInTheDocument();
    await expect.element(success).not.toBeInTheDocument();
  },
);
