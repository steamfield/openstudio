/** Builds the administrator's ordered model list from catalogs and saved allowances. */
import type { OrganizationProvider } from '@openstudio/assistant/proxy-wire';
import type { AllowedModel, CatalogModel } from '../../../accounts/api';
import { modelRow } from '../../../assistant/model-groups';

/** Providers in the order used by the administrator board. */
export const KEY_ORDER: readonly OrganizationProvider[] = [
  'anthropic',
  'openai',
  'openrouter',
  'gemini',
];

/** One provider's independently loaded catalog. */
export type CatalogState =
  | { status: 'loading' }
  | { status: 'loaded'; models: CatalogModel[] }
  | { status: 'failed'; message: string };

/** Catalog states indexed by the organization provider that pays for requests. */
export type Catalogs = Partial<Record<OrganizationProvider, CatalogState>>;

/** A model row paired with the provider whose credential it uses. */
export interface SettingsModel {
  provider: OrganizationProvider;
  model: CatalogModel;
}

/** Identifies models independently of ids shared by different providers. */
export function modelKey(model: { provider: OrganizationProvider; id: string }): string {
  return JSON.stringify([model.provider, model.id]);
}

/** Appends allowed models missing from each provider's loaded catalog. */
export function modelList(catalogs: Catalogs, allowed: AllowedModel[]): SettingsModel[] {
  return KEY_ORDER.flatMap((provider) => {
    const catalog = catalogs[provider];
    const models = catalog?.status === 'loaded' ? catalog.models : [];
    const ids = new Set(models.map((model) => model.id));
    return [
      ...models,
      ...allowed
        .filter((model) => model.provider === provider && !ids.has(model.id))
        .map((model) => ({
          ...model,
          tested: false,
          contextLength: model.contextLength ?? undefined,
        })),
    ].map((model) => ({ provider, model }));
  });
}

/** Captures catalog metadata when a priced model is first allowed. */
export function allowance(row: SettingsModel): AllowedModel | null {
  if (!row.model.pricing) return null;
  return {
    provider: row.provider,
    id: row.model.id,
    label: modelRow(row.model).name,
    pricing: row.model.pricing,
    contextLength: row.model.contextLength ?? null,
  };
}

/** Applies an allow or clear action to exactly the supplied model rows. */
export function toggleAllowances(
  allowed: AllowedModel[],
  targets: SettingsModel[],
  checked: boolean,
): AllowedModel[] {
  const targetKeys = new Set(
    targets.map((row) => modelKey({ provider: row.provider, id: row.model.id })),
  );
  if (!checked) return allowed.filter((model) => !targetKeys.has(modelKey(model)));
  const selected = new Set(allowed.map(modelKey));
  const additions = targets
    .filter((row) => !selected.has(modelKey({ provider: row.provider, id: row.model.id })))
    .flatMap((row) => {
      const model = allowance(row);
      return model ? [model] : [];
    });
  return [...allowed, ...additions];
}

/** Orders allowances as they appear in the complete, unfiltered list. */
export function orderedAllowances(rows: SettingsModel[], allowed: AllowedModel[]): AllowedModel[] {
  const byKey = new Map(allowed.map((model) => [modelKey(model), model]));
  return rows.flatMap((row) => {
    const saved = byKey.get(modelKey({ provider: row.provider, id: row.model.id }));
    return saved ? [saved] : [];
  });
}

/** Compares model membership and metadata without treating catalog order as a user edit. */
export function sameAllowances(left: AllowedModel[], right: AllowedModel[]): boolean {
  if (left.length !== right.length) return false;
  const saved = new Map(right.map((model) => [modelKey(model), JSON.stringify(model)]));
  return left.every((model) => saved.get(modelKey(model)) === JSON.stringify(model));
}
