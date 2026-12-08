/** Checks model identity where two allowed providers use the same id. */
import type { OrganizationAssistant } from '@openstudio/assistant/proxy-wire';
import { expect, it } from 'vitest';
import { modelProvider, organizationModels } from './organization';

it('keeps the first provider, price and order for duplicate model ids', () => {
  const config: OrganizationAssistant = {
    enabled: true,
    sendRows: true,
    ownKeys: true,
    defaultModel: { provider: 'openrouter', id: 'shared' },
    models: [
      {
        provider: 'openrouter',
        id: 'shared',
        label: 'First',
        pricing: { input: 1, output: 2 },
        contextLength: 1000,
      },
      {
        provider: 'anthropic',
        id: 'shared',
        label: 'Second',
        pricing: { input: 3, output: 4 },
        contextLength: 2000,
      },
      {
        provider: 'openai',
        id: 'other',
        label: 'Other',
        pricing: { input: 5, output: 6 },
        contextLength: null,
      },
    ],
  };
  expect(organizationModels(config)).toEqual([
    {
      id: 'shared',
      label: 'First',
      pricing: { input: 1, output: 2 },
      contextLength: 1000,
      tested: false,
      suggested: true,
    },
    { id: 'other', label: 'Other', pricing: { input: 5, output: 6 }, tested: false },
  ]);
  expect([
    modelProvider(config, 'shared'),
    modelProvider(config, 'other'),
    modelProvider(config, 'gone'),
  ]).toEqual(['openrouter', 'openai', undefined]);
});
