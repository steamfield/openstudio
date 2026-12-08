/** Renders searchable provider catalogs beside their retained allowed models. */
import { PROVIDERS } from '@openstudio/assistant/providers';
import { useRef, useState } from 'react';
import type { AllowedModel } from '../../../accounts/api';
import { contextLabel, matchesQuery, modelRow } from '../../../assistant/model-groups';
import { Button, Checkbox, Field, Notice, Select, TextField, Working } from '../../../ui';
import {
  type Catalogs,
  KEY_ORDER,
  modelKey,
  type SettingsModel,
  toggleAllowances,
} from './model-list';

/** Shows catalog status per provider and applies bulk actions only to filtered rows. */
export function Models({
  rows,
  catalogs,
  allowed,
  onChange,
  onRetry,
  disabled,
}: {
  rows: SettingsModel[];
  catalogs: Catalogs;
  allowed: AllowedModel[];
  onChange: (models: AllowedModel[]) => void;
  onRetry: (provider: SettingsModel['provider']) => void;
  disabled: boolean;
}) {
  const [query, setQuery] = useState('');
  const [provider, setProvider] = useState('all');
  const [allowedOnly, setAllowedOnly] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = new Set(allowed.map(modelKey));
  const rowKey = (row: SettingsModel) => modelKey({ provider: row.provider, id: row.model.id });
  const shown = rows.filter(
    (row) =>
      (provider === 'all' || row.provider === provider) &&
      matchesQuery(row.model, query) &&
      (!allowedOnly || selected.has(rowKey(row))),
  );
  const canAllow = shown.filter((row) => row.model.pricing);
  const failed = Object.values(catalogs).some((catalog) => catalog.status === 'failed');
  const incomplete = Object.values(catalogs).some((catalog) => catalog.status !== 'loaded');
  const providers = KEY_ORDER.filter(
    (provider) => catalogs[provider] || rows.some((row) => row.provider === provider),
  );

  function toggle(targets: SettingsModel[], checked: boolean) {
    onChange(toggleAllowances(allowed, targets, checked));
  }
  const clearSearch = () => {
    setQuery('');
    inputRef.current?.focus();
  };
  return (
    <section aria-labelledby="models-heading" className="grid gap-3">
      <h2 id="models-heading" className="type-heading">
        Models
      </h2>
      <p className="type-body text-muted">
        Members can choose only allowed models. The server refuses a request for any other. Prices
        are per million tokens, from each provider's list; they are what the weekly limit counts.
      </p>
      <div className="grid grid-cols-4 items-end gap-4">
        <div className="col-span-2">
          <Field label="Search models" layout="stack">
            <TextField
              label="Search models"
              value={query}
              onChange={setQuery}
              inputRef={inputRef}
            />
          </Field>
        </div>
        <Field label="Provider" layout="stack">
          <Select
            label="Provider"
            value={provider}
            onChange={setProvider}
            options={[
              { value: 'all', label: 'All providers' },
              ...providers.map((provider) => ({
                value: provider,
                label: PROVIDERS[provider].label,
              })),
            ]}
          />
        </Field>
        <Checkbox label="Allowed only" value={allowedOnly} onChange={setAllowedOnly} />
      </div>
      <output className="type-body text-muted">
        {incomplete || !rows.length
          ? `${allowed.length} allowed`
          : `${allowed.length} of ${rows.length} allowed`}
      </output>
      {/* The catalog can hold hundreds of rows; it scrolls on its own so the policy and Save stay near. */}
      <div className="max-h-120 overflow-y-auto">
        <table aria-label="Models" className="type-body w-full table-fixed text-left">
          <thead className="type-body-strong sticky top-0 z-10 border-b border-line-strong bg-canvas">
            <tr>
              <th scope="col" className="w-16 py-2 pr-2">
                Allowed
              </th>
              <th scope="col" className="w-1/3 py-2 pr-4">
                Model
              </th>
              <th scope="col" className="py-2 pr-4">
                Provider
              </th>
              <th scope="col" className="py-2 pr-4">
                Input per 1M
              </th>
              <th scope="col" className="py-2 pr-4">
                Output per 1M
              </th>
              <th scope="col" className="w-20 py-2">
                Context
              </th>
            </tr>
          </thead>
          {KEY_ORDER.filter((p) => provider === 'all' || p === provider).map((p) => {
            const catalog = catalogs[p];
            return (
              <tbody key={p}>
                {catalog?.status === 'loading' && (
                  <tr>
                    <td colSpan={6} className="py-3">
                      <Working label={`Loading models from ${PROVIDERS[p].label}`} />
                    </td>
                  </tr>
                )}
                {catalog?.status === 'failed' && (
                  <tr>
                    <td colSpan={6} className="py-3">
                      <Notice
                        tone="warning"
                        title={`${PROVIDERS[p].label}'s model list can't be fetched`}
                        actions={<Button onPress={() => onRetry(p)}>Try again</Button>}
                      >
                        {`${catalog.message} Models you already allowed keep working. To allow others, try again.`}
                      </Notice>
                    </td>
                  </tr>
                )}
                {shown
                  .filter((row) => row.provider === p)
                  .map((row, index) => (
                    <ModelTableRow
                      key={`${rowKey(row)}:${index}`}
                      row={row}
                      checked={selected.has(rowKey(row))}
                      disabled={disabled}
                      onChange={(value) => toggle([row], value)}
                    />
                  ))}
              </tbody>
            );
          })}
        </table>
      </div>
      {!shown.length && query.trim() && (
        <div className="grid justify-items-start gap-2">
          <p className="type-body">{`No models match "${query}". The search looks at names and model ids across all ${rows.length} models.`}</p>
          <Button onPress={clearSearch}>Clear search</Button>
        </div>
      )}
      <div className="flex items-center gap-3">
        <Button isDisabled={disabled || !canAllow.length} onPress={() => toggle(shown, true)}>
          {canAllow.length ? `Allow all ${canAllow.length} shown` : 'Allow all shown'}
        </Button>
        <Button
          isDisabled={disabled || !shown.some((row) => selected.has(rowKey(row)))}
          onPress={() => toggle(shown, false)}
        >
          Clear shown
        </Button>
        <span className="type-caption ml-auto text-muted">
          {failed
            ? `Showing ${shown.filter((row) => selected.has(rowKey(row))).length} of ${allowed.length} allowed. The rest of the list shows once it loads`
            : `Showing ${shown.length} of ${rows.length}`}
        </span>
      </div>
    </section>
  );
}

function ModelTableRow({
  row,
  checked,
  disabled,
  onChange,
}: {
  row: SettingsModel;
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  const { model, provider } = row;
  const name = modelRow(model).name;
  return (
    <tr className="border-b border-line">
      <td className="py-2 pr-2">
        <Checkbox
          label={`Allow ${name}`}
          hideLabel
          value={checked}
          isDisabled={disabled || !model.pricing}
          onChange={onChange}
        />
      </td>
      <td className="py-2 pr-4">
        <span className="block truncate" title={name}>
          {name}
        </span>
        <span className="type-data block truncate text-muted" title={model.id}>
          {model.id}
        </span>
      </td>
      <td className="py-2 pr-4">{PROVIDERS[provider].label}</td>
      <td className="type-data py-2 pr-4">
        {model.pricing ? `$${model.pricing.input.toFixed(2)}` : 'No price'}
      </td>
      <td className="type-data py-2 pr-4">
        {model.pricing ? `$${model.pricing.output.toFixed(2)}` : 'No price'}
      </td>
      <td className="type-data py-2">
        {model.contextLength ? contextLabel(model.contextLength) : ''}
      </td>
    </tr>
  );
}
