/** Coordinates settings reads, independent catalogs and the two ordered settings writes. */
import type { OrganizationProvider } from '@openstudio/assistant/proxy-wire';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccountError,
  type AccountsApi,
  type AllowedModel,
  type AssistantPolicyInput,
  type AssistantSettings,
} from '../../../accounts/api';
import { adminFailure } from '../../admin-failure';
import {
  type Catalogs,
  modelKey,
  modelList,
  orderedAllowances,
  sameAllowances,
} from './model-list';

/** The editable policy and allowed models, separate from credential metadata. */
export interface SettingsDraft {
  policy: AssistantPolicyInput;
  models: AllowedModel[];
}

function draftFor(settings: AssistantSettings): SettingsDraft {
  const { enabled, sendRows, ownKeys, defaultModel, defaultWeeklyLimitUsd, models } = settings;
  return { policy: { enabled, sendRows, ownKeys, defaultModel, defaultWeeklyLimitUsd }, models };
}

/** Loads settings and keeps edits available when a refresh or policy write fails. */
export function useSettings(api: AccountsApi, onSaved: () => void) {
  const [settings, setSettings] = useState<AssistantSettings | null>(null);
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [catalogs, setCatalogs] = useState<Catalogs>({});
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const live = useRef(true);
  const requests = useRef(new Map<OrganizationProvider, AbortController>());

  const loadCatalog = useCallback(
    async (provider: OrganizationProvider) => {
      requests.current.get(provider)?.abort();
      const controller = new AbortController();
      requests.current.set(provider, controller);
      setCatalogs((old) => ({ ...old, [provider]: { status: 'loading' } }));
      try {
        const models = await api.assistantCatalog(provider, controller.signal);
        if (!controller.signal.aborted && live.current)
          setCatalogs((old) => ({ ...old, [provider]: { status: 'loaded', models } }));
      } catch (cause) {
        if (!controller.signal.aborted && live.current)
          setCatalogs((old) => ({
            ...old,
            [provider]: { status: 'failed', message: adminFailure(cause) },
          }));
      }
    },
    [api],
  );

  useEffect(() => {
    live.current = true;
    void api
      .assistantSettings()
      .then((loaded) => {
        if (!live.current) return;
        setSettings(loaded);
        setDraft(draftFor(loaded));
        for (const key of loaded.keys) if (key.readable) void loadCatalog(key.provider);
      })
      .catch((cause: unknown) => {
        if (live.current) setError(adminFailure(cause));
      });
    return () => {
      live.current = false;
      for (const controller of requests.current.values()) controller.abort();
    };
  }, [api, loadCatalog]);

  /** Refreshes credential metadata while preserving unsaved form values. */
  async function keysChanged(provider: OrganizationProvider, removed: boolean) {
    if (removed) {
      requests.current.get(provider)?.abort();
      setCatalogs((old) => {
        const next = { ...old };
        delete next[provider];
        return next;
      });
    } else void loadCatalog(provider);
    try {
      const loaded = await api.assistantSettings();
      if (live.current) {
        setSettings(loaded);
        setError('');
      }
    } catch (cause) {
      if (live.current) setError(adminFailure(cause));
    }
  }

  const rows = modelList(catalogs, draft?.models ?? []);
  const models = orderedAllowances(rows, draft?.models ?? []);
  const modelsChanged = Boolean(settings && !sameAllowances(models, settings.models));
  const dirty = Boolean(
    settings &&
      draft &&
      (modelsChanged || JSON.stringify(draft.policy) !== JSON.stringify(draftFor(settings).policy)),
  );

  function changeModels(next: AllowedModel[]) {
    setDraft((old) => {
      if (!old) return old;
      const current = old.policy.defaultModel;
      const defaultModel =
        current && next.some((model) => modelKey(model) === modelKey(current)) ? current : null;
      return { models: next, policy: { ...old.policy, defaultModel } };
    });
  }

  /** Reloads the committed list after a partial save, retaining the attempted policy. */
  async function recoverPolicy(policy: AssistantPolicyInput, fallback: AllowedModel[]) {
    try {
      const loaded = await api.assistantSettings();
      setSettings(loaded);
      setDraft({ models: loaded.models, policy });
    } catch (cause) {
      setDraft({ models: fallback, policy });
      setError(adminFailure(cause));
    }
  }

  async function save() {
    if (!draft || !dirty || saving) return;
    setSaving(true);
    setError('');
    setFields({});
    let written: AllowedModel[] | null = null;
    try {
      if (modelsChanged) written = await api.replaceAllowedModels(models);
      await api.setAssistantPolicy(draft.policy);
    } catch (cause) {
      if (
        cause instanceof AccountError &&
        ['defaultModel', 'defaultWeeklyLimitUsd'].includes(cause.field ?? '')
      )
        setFields({ [cause.field ?? '']: cause.message });
      else setError(adminFailure(cause));
      if (written) await recoverPolicy(draft.policy, written);
      setSaving(false);
      return;
    }
    try {
      const loaded = await api.assistantSettings();
      setSettings(loaded);
      setDraft(draftFor(loaded));
      onSaved();
    } catch (cause) {
      setError(adminFailure(cause));
    } finally {
      setSaving(false);
    }
  }

  return {
    settings,
    draft,
    setDraft,
    rows,
    catalogs,
    error,
    fields,
    saving,
    dirty,
    changeModels,
    save,
    keysChanged,
    loadCatalog,
  };
}
