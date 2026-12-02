/** Groups and searches a provider's model list for the model picker. */

import type { ModelInfo } from '@openstudio/assistant/model-client';

/** One picker row: the model, the name shown inside its vendor's section, and its vendor. */
export interface ModelRow {
  model: ModelInfo;
  name: string;
  vendor: string;
}

/** A titled run of rows. */
export interface ModelSection {
  title: string;
  rows: ModelRow[];
}

export const SUGGESTED_SECTION = 'Suggested';
export const TESTED_SECTION = 'Tested with OpenStudio';
export const OTHER_SECTION = 'Other';

/**
 * Splits "Anthropic: Claude Sonnet 5.5" into its vendor and name, as OpenRouter
 * names its models. A label without the prefix takes the id's prefix as vendor.
 */
export function modelRow(model: ModelInfo): ModelRow {
  const colon = model.label.indexOf(': ');
  if (colon > 0)
    return { model, vendor: model.label.slice(0, colon), name: model.label.slice(colon + 2) };
  const slash = model.id.indexOf('/');
  return { model, vendor: slash > 0 ? model.id.slice(0, slash) : '', name: model.label };
}

/** A model costs nothing when both of its listed prices are zero. */
export function isFree(model: ModelInfo): boolean {
  return model.pricing !== undefined && model.pricing.input === 0 && model.pricing.output === 0;
}

/** Every whitespace-separated token must appear in the label or id, in any order. */
export function matchesQuery(model: ModelInfo, query: string): boolean {
  const haystack = `${model.label} ${model.id}`.toLocaleLowerCase();
  return query
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => haystack.includes(token));
}

/**
 * Suggested models first, in `suggestedOrder`, then tested models, then one section per vendor A to Z, with vendors that
 * list a single model gathered under "Other" at the end.
 */
export function sectionModels(
  models: readonly ModelInfo[],
  suggestedOrder: readonly string[] = [],
): ModelSection[] {
  const suggested: ModelRow[] = [];
  const tested: ModelRow[] = [];
  const byVendor = new Map<string, ModelRow[]>();
  for (const model of models) {
    const row = modelRow(model);
    if (model.suggested) {
      suggested.push(row);
      continue;
    }
    if (model.tested) {
      tested.push(row);
      continue;
    }
    const rows = byVendor.get(row.vendor) ?? [];
    rows.push(row);
    byVendor.set(row.vendor, rows);
  }
  const vendors: ModelSection[] = [];
  const other: ModelRow[] = [];
  for (const [vendor, rows] of [...byVendor].sort(([a], [b]) => a.localeCompare(b))) {
    if (rows.length > 1 && vendor) vendors.push({ title: vendor, rows });
    else other.push(...rows);
  }
  // A suggested model missing from the order goes last instead of first.
  const rank = (id: string) => {
    const index = suggestedOrder.indexOf(id);
    return index === -1 ? Number.POSITIVE_INFINITY : index;
  };
  suggested.sort((a, b) => rank(a.model.id) - rank(b.model.id));
  return [
    ...(suggested.length ? [{ title: SUGGESTED_SECTION, rows: suggested }] : []),
    ...(tested.length ? [{ title: TESTED_SECTION, rows: tested }] : []),
    ...vendors,
    ...(other.length ? [{ title: OTHER_SECTION, rows: other }] : []),
  ];
}

/** "200K" or "1M" tokens of context. */
export function contextLabel(tokens: number): string {
  if (tokens >= 1_000_000) return `${Number((tokens / 1_000_000).toFixed(1))}M`;
  return `${Math.round(tokens / 1000)}K`;
}

function dollars(amount: number): string {
  if (amount >= 10) return `$${Math.round(amount)}`;
  const fixed = amount.toFixed(2);
  return `$${fixed.endsWith('.00') ? fixed.slice(0, -3) : fixed}`;
}

/** The row's muted meta: context, then the price per million input and output tokens. */
export function modelMeta(model: ModelInfo): string | undefined {
  const parts: string[] = [];
  if (model.contextLength) parts.push(contextLabel(model.contextLength));
  if (model.pricing)
    parts.push(
      isFree(model) ? 'Free' : `${dollars(model.pricing.input)} / ${dollars(model.pricing.output)}`,
    );
  return parts.length ? parts.join(' · ') : undefined;
}
