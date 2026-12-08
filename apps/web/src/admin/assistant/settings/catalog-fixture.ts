/** Provides provider-shaped catalog fixtures and observable model rows for browser cases. */
import type { AllowedModel } from '../../../accounts/api';

/** A provider-native OpenRouter entry, including optional catalog metadata. */
export interface RouterEntry {
  id: string;
  name: string;
  supported_parameters: string[];
  pricing?: { prompt: string; completion: string };
  context_length?: number;
}

/** Builds a large tool-capable list plus entries the real adapter must omit. */
export function openRouterModels(n: number): { data: RouterEntry[] } {
  const named = [
    ['deepseek/deepseek-v4.1-flash-1017', 'DeepSeek: DeepSeek V4.1 Flash'],
    ['deepseek/standard', 'DeepSeek: DeepSeek V4.1 Standard'],
    ['moonshotai/kimi-hidden-id', 'Moonshot: K3.1 Pro'],
  ];
  return {
    data: [
      ...Array.from({ length: n }, (_, index) => ({
        id: named[index]?.[0] ?? `vendor/model-${index}`,
        name: named[index]?.[1] ?? `Vendor: Model ${index}`,
        supported_parameters: ['tools'],
        pricing: { prompt: '0.0000002', completion: '0.0000008' },
        context_length: 200000,
      })),
      { id: 'vendor/no-tools', name: 'No tools', supported_parameters: [] },
      { id: 'vendor/fit:batch', name: 'Batch', supported_parameters: ['tools'] },
    ],
  };
}

/** Returns the whole saved row expected when allowing a fixture entry. */
export function allowedEntry(entry: RouterEntry): AllowedModel {
  return {
    provider: 'openrouter',
    id: entry.id,
    label: entry.name.split(': ').at(-1) ?? entry.name,
    pricing: { input: 0.2, output: 0.8 },
    contextLength: entry.context_length ?? null,
  };
}

/** Returns all model table cells, including its accessible checkbox column. */
export function entryCells(entry: RouterEntry): string[] {
  return [
    '',
    `${allowedEntry(entry).label}${entry.id}`,
    'OpenRouter',
    entry.pricing ? '$0.20' : 'No price',
    entry.pricing ? '$0.80' : 'No price',
    entry.context_length ? '200K' : '',
  ];
}
