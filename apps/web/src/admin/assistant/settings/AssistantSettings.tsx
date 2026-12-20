/** Composes credential management and the organization's assistant settings form. */
import type { AccountsApi } from '../../../accounts/api';
import { Button, Loading, Notice, useLoadingTransition } from '../../../ui';
import { Models } from './Models';
import { Policy } from './Policy';
import { ProviderKeys } from './ProviderKeys';
import { useSettings } from './use-settings';

/** Loads administrator settings and saves models before their dependent policy. */
export function AssistantSettings({ api, onSaved }: { api: AccountsApi; onSaved: () => void }) {
  const state = useSettings(api, onSaved);
  const { settings, draft } = state;
  const loading = useLoadingTransition(!state.error && (!settings || !draft));
  if (!settings || !draft || loading.visible)
    return (
      <div className="pt-6">
        {state.error ? (
          <Notice tone="danger" title={state.error} />
        ) : (
          <Loading
            label="Loading assistant settings"
            layout="settings"
            transition={loading.props}
          />
        )}
      </div>
    );
  return (
    <div className="grid gap-8 pt-6">
      <ProviderKeys api={api} keys={settings.keys} onChanged={state.keysChanged} />
      <form
        noValidate
        className="grid gap-8"
        onSubmit={(event) => {
          event.preventDefault();
          void state.save();
        }}
      >
        <Models
          rows={state.rows}
          catalogs={state.catalogs}
          allowed={draft.models}
          onChange={state.changeModels}
          onRetry={(provider) => void state.loadCatalog(provider)}
          disabled={state.saving}
        />
        <Policy
          policy={draft.policy}
          models={state.rows.flatMap((row) =>
            draft.models.filter(
              (model) => model.provider === row.provider && model.id === row.model.id,
            ),
          )}
          fields={state.fields}
          disabled={state.saving}
          onChange={(policy) => state.setDraft((old) => old && { ...old, policy })}
        />
        <div className="grid gap-3">
          {state.error && <Notice tone="danger" title={state.error} />}
          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary" isDisabled={!state.dirty || state.saving}>
              Save changes
            </Button>
            {state.dirty && <span className="type-body text-muted">Unsaved changes</span>}
          </div>
        </div>
      </form>
    </div>
  );
}
