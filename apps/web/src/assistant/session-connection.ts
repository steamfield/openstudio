/** Connects providers and workspace policy, keeping tab-wide key and model choices. */
import {
  type ModelClient,
  type ModelInfo,
  ProviderError,
  type ProviderId,
} from '@openstudio/assistant/model-client';
import { createModelClient, PROVIDERS } from '@openstudio/assistant/providers';
import { createProxyClient } from '@openstudio/assistant/proxy-client';
import type { OrganizationAssistant } from '@openstudio/assistant/proxy-wire';
import { connectCopy } from './assistant-copy';
import type { ConnectInput, OrganizationView, SessionDeps } from './assistant-session';
import { announceKeyChange } from './key-present';
import {
  forgetKey,
  getKey,
  type KeptKey,
  type KeyLine,
  KeyStorageError,
  keepKey,
  keyLines,
} from './keys/vault';
import { readModelChoice, writeModelChoice } from './model-choice';
import {
  type MemberUsage,
  modelProvider,
  organizationModels,
  readOrganization,
  readOrganizationModel,
  readUsage,
  writeOrganizationModel,
} from './organization';
import type { ConnectionHost } from './session-host';

/** Describes the policy independently of the connection it may allow. */
function organizationPolicy(
  host: string,
  config: OrganizationAssistant,
  usage?: MemberUsage,
): OrganizationView {
  const status = !config.enabled ? 'off' : config.models.length ? 'on' : 'noModels';
  return {
    host,
    status,
    ownKeys: config.ownKeys,
    rows: config.sendRows,
    ...(usage ? { usage } : {}),
    ...(status === 'off'
      ? { notice: 'The assistant is turned off for this workspace. Ask an admin to turn it on.' }
      : status === 'noModels'
        ? { notice: "This workspace's assistant has no models yet. Ask an admin to add one." }
        : {}),
  };
}
const ownKeyHosts = new Set<string>();
const organizationChoices = new Map<string, string>();
// Keeps the tab's provider and model choice across chart switches without storing a key.
let lastChoice: { provider: ProviderId; model?: string } | null = null;
function mergeModels(
  provider: ProviderId,
  listed: readonly ModelInfo[],
  preferred?: string,
): { models: ModelInfo[]; model: string } {
  const choice =
    preferred ||
    (lastChoice?.provider === provider ? lastChoice.model : undefined) ||
    readModelChoice(provider);
  const models = [...listed];
  if (provider === 'custom' && choice && !models.some((entry) => entry.id === choice)) {
    models.unshift({ id: choice, label: choice, tested: false });
  }
  if (!models.length) {
    for (const id of PROVIDERS[provider].testedModels) {
      models.push({ id, label: id, tested: true });
    }
  }
  return { models, model: models.some((entry) => entry.id === choice) ? (choice ?? '') : '' };
}

async function resolveRestoreModels(
  client: ModelClient,
  kept: KeptKey,
  signal: AbortSignal,
): Promise<{ models: ModelInfo[]; model: string }> {
  const preferred = lastChoice?.provider === kept.provider ? lastChoice.model : undefined;
  try {
    return mergeModels(kept.provider, await client.listModels(signal), preferred);
  } catch (error) {
    if (signal.aborted) throw error;
    if (error instanceof ProviderError && error.kind === 'auth') throw error;
    const fallback = mergeModels(kept.provider, [], preferred);
    if (fallback.models.length) return fallback;
    throw error;
  }
}

async function announceVaultSessionState(): Promise<void> {
  const lines = await keyLines();
  announceKeyChange(lines.some((line) => !line.remembered));
}

async function firstKeptKey(): Promise<KeptKey | null> {
  const lines = await keyLines();
  const preferred = lastChoice?.provider;
  const ordered = [
    ...lines.filter((line) => line.provider === preferred),
    ...lines.filter((line) => line.provider !== preferred),
  ];
  for (const line of ordered) {
    const kept = await getKey(line.provider);
    if (kept) return kept;
  }
  return null;
}

/** Creates the connection controller for a chart session. */
export function createSessionConnection(host: ConnectionHost) {
  const { state, deps, noneConnection } = host;
  let organizationConfig: OrganizationAssistant | undefined;
  let connectError: string | undefined;
  let restoring = false;
  function failConnection(error: unknown, provider: ProviderId, baseUrl?: string): void {
    if (!(error instanceof ProviderError || error instanceof KeyStorageError)) {
      console.error('Assistant connect failed unexpectedly.', {
        provider,
        errorClass: error instanceof Error ? error.name : typeof error,
      });
    }
    state.activeClient = null;
    state.connection = noneConnection;
    connectError = connectCopy(error, provider, baseUrl);
  }

  /** Recheck policy for every turn that could disclose rows or an image. */
  async function sharingAllowed(signal: AbortSignal): Promise<boolean | 'unavailable'> {
    const target = deps.organization;
    if (!target) return true;
    const epoch = state.connectEpoch;
    const latest = await readOrganization(target.transport, signal);
    if (signal.aborted || state.disposed || epoch !== state.connectEpoch || !state.organization)
      return false;
    if (latest.kind === 'failed') {
      state.organization = { ...state.organization, error: latest.message };
      // The reply or suggestion reports the failure before notifying observers of paused rows.
      return 'unavailable';
    }
    const { config } = latest;
    const connection = state.connection;
    const allowed =
      connection.state === 'connected' &&
      (connection.organization
        ? config.enabled && modelProvider(config, connection.model) === connection.key.provider
        : config.ownKeys);
    if (allowed && config.sendRows) return true;
    state.organization = organizationPolicy(target.host, config, state.organization.usage);
    host.notify();
    return false;
  }

  async function refreshUsage(): Promise<void> {
    const { connection } = state;
    if (!deps.organization || connection.state !== 'connected' || !connection.organization) return;
    const epoch = state.connectEpoch;
    const signal = state.connectAbort?.signal;
    if (!signal || signal.aborted) return;
    try {
      const usage = await readUsage(deps.organization.transport, signal);
      if (state.disposed || epoch !== state.connectEpoch || !usage || !state.organization) return;
      state.organization = { ...state.organization, usage };
      host.notify();
    } catch (error) {
      if (!signal.aborted) throw error;
    }
  }

  /** Restores workspace policy without replacing a live workspace connection on a failed read.
   * @throws {DOMException} When the connection attempt is aborted.
   */
  async function restoreOrganization(
    epoch: number,
    signal: AbortSignal,
    force = false,
  ): Promise<boolean> {
    const target = deps.organization;
    if (!target) return false;
    const result = await readOrganization(target.transport, signal);
    if (state.disposed || epoch !== state.connectEpoch) return true;
    const { connection, organization } = state;
    if (result.kind === 'failed') {
      if (force) {
        if (organization) state.organization = { ...organization, error: result.message };
        connectError = result.message;
        host.notify();
        return true;
      }
      if (connection.state === 'connected' && connection.organization && organization) {
        state.organization = { ...organization, error: result.message };
        return true;
      }
      state.organization = {
        host: target.host,
        status: 'unavailable',
        notice: result.message,
        ownKeys: true,
        rows: true,
      };
      return false;
    }
    const config = result.config;
    organizationConfig = config;
    state.organization = organizationPolicy(target.host, config, state.organization?.usage);
    if (state.organization.status !== 'on') {
      if (!config.ownKeys || (connection.state === 'connected' && connection.organization)) {
        state.connection = noneConnection;
        state.activeClient = null;
      }
      return !config.ownKeys;
    }
    if (!force && config.ownKeys && ownKeyHosts.has(target.host)) return false;
    connectOrganization(config, target);
    await refreshUsage();
    return true;
  }

  function connectOrganization(
    config: OrganizationAssistant,
    target: NonNullable<SessionDeps['organization']>,
  ): void {
    const models = organizationModels(config);
    const listed = (id: string | undefined) =>
      id !== undefined && models.some((entry) => entry.id === id);
    const tab = organizationChoices.get(target.host);
    const stored = readOrganizationModel(target.host);
    const model = [tab, stored].find(listed) ?? config.defaultModel?.id ?? '';
    const provider = modelProvider(config, model) ?? config.models[0].provider;
    const previous = state.conversationModel;
    if (previous && (previous.provider !== provider || previous.model !== model))
      host.resetConversationForSwitch(provider, model, state.transcript.entries.length > 0);
    state.activeClient = createProxyClient(provider, target.transport);
    state.connection = {
      state: 'connected',
      organization: true,
      key: { provider, label: '', remembered: false },
      models,
      model,
    };
    state.conversationModel = { provider, model };
    connectError = undefined;
    host.notify();
  }

  function restored(epoch: number): void {
    if (epoch !== state.connectEpoch) return;
    restoring = false;
    host.notify();
    host.resumeFindData();
  }

  async function useOrganization(): Promise<void> {
    if (state.disposed || !deps.organization) return;
    ownKeyHosts.delete(deps.organization.host);
    host.stop();
    const { epoch, signal } = host.nextConnectAttempt();
    restoring = true;
    host.notify();
    try {
      await restoreOrganization(epoch, signal, true);
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      restored(epoch);
    }
  }

  async function restore(): Promise<void> {
    restoring = true;
    host.notify();
    const { epoch, signal } = host.nextConnectAttempt();
    try {
      if (deps.organization) {
        const connected = await restoreOrganization(epoch, signal);
        if (epoch !== state.connectEpoch || connected) return;
      }
      const kept = await firstKeptKey();
      if (epoch !== state.connectEpoch) return;
      if (!kept) {
        await announceVaultSessionState();
        return;
      }
      const baseUrl = kept.provider === 'custom' ? kept.baseUrl : undefined;
      state.connection = { state: 'checking', provider: kept.provider };
      connectError = undefined;
      host.notify();
      try {
        const client = await createModelClient(kept.provider, {
          key: kept.key,
          ...(baseUrl ? { baseUrl } : {}),
        });
        if (epoch !== state.connectEpoch) return;
        const { models, model } = await resolveRestoreModels(client, kept, signal);
        if (epoch !== state.connectEpoch) return;
        const keyLine: KeyLine = {
          provider: kept.provider,
          label: kept.label,
          remembered: kept.remembered,
          ...(baseUrl === undefined ? {} : { baseUrl }),
        };
        state.activeClient = client;
        state.connection = { state: 'connected', key: keyLine, models, model };
        connectError = undefined;
        lastChoice = { provider: kept.provider, model };
        state.conversationModel = { provider: kept.provider, model };
        await announceVaultSessionState();
        host.notify();
      } catch (error) {
        if (epoch !== state.connectEpoch || signal.aborted) return;
        failConnection(error, kept.provider, baseUrl);
        host.notify();
      }
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      restored(epoch);
    }
  }

  async function connect(input: ConnectInput): Promise<void> {
    if (state.disposed || state.organization?.ownKeys === false) return;
    restoring = false;
    host.stop();
    const { epoch, signal } = host.nextConnectAttempt();
    const previous = state.connection;
    const previousClient = state.activeClient;
    const key = (input.key ?? '').trim();
    const baseUrl = input.provider === 'custom' ? input.baseUrl?.trim() || undefined : undefined;
    state.connection = { state: 'checking', provider: input.provider };
    connectError = undefined;
    host.notify();
    try {
      if (input.provider !== 'custom' && !key) {
        throw new KeyStorageError('Enter an API key before connecting.');
      }
      const client = await createModelClient(input.provider, {
        key,
        ...(baseUrl ? { baseUrl } : {}),
      });
      if (epoch !== state.connectEpoch) return;
      await client.checkKey(signal);
      if (epoch !== state.connectEpoch) return;
      const listed = await client.listModels(signal);
      if (epoch !== state.connectEpoch) return;
      const { models, model } = mergeModels(
        input.provider,
        listed,
        input.model?.trim() || undefined,
      );
      const keyLine = await keepKey(input.provider, key, {
        remember: input.remember,
        ...(baseUrl ? { baseUrl } : {}),
        hostname: deps.hostname,
      });
      if (epoch !== state.connectEpoch) return;
      const previousModel = state.conversationModel;
      if (
        previousModel &&
        (previousModel.provider !== input.provider || previousModel.model !== model)
      ) {
        host.resetConversationForSwitch(
          input.provider,
          model,
          Boolean(model) && state.transcript.entries.length > 0,
        );
      }
      if (deps.organization) ownKeyHosts.add(deps.organization.host);
      state.activeClient = client;
      state.connection = { state: 'connected', key: keyLine, models, model };
      connectError = undefined;
      lastChoice = { provider: input.provider, model };
      if (input.provider === 'custom' && model) writeModelChoice(input.provider, model);
      state.conversationModel = { provider: input.provider, model };
      await announceVaultSessionState();
      host.notify();
      host.resumeFindData();
    } catch (error) {
      if (epoch !== state.connectEpoch || signal.aborted) return;
      failConnection(error, input.provider, baseUrl);
      if (previous.state === 'connected') {
        state.connection = previous;
        state.activeClient = previousClient;
      }
      host.notify();
    }
  }

  function clearConnectError(): void {
    if (state.disposed || connectError === undefined) return;
    connectError = undefined;
    host.notify();
  }

  async function forget(): Promise<void> {
    const { connection } = state;
    if (connection.state === 'connected' && connection.organization) return;
    if (deps.organization) ownKeyHosts.delete(deps.organization.host);
    restoring = false;
    host.stop();
    const provider =
      connection.state === 'connected'
        ? connection.key.provider
        : connection.state === 'checking'
          ? connection.provider
          : lastChoice?.provider;
    const remembered = connection.state === 'connected' && connection.key.remembered;
    connectError = undefined;
    host.disconnected();

    lastChoice = null;
    try {
      if (provider) await forgetKey(provider);
    } catch (error) {
      if (error instanceof KeyStorageError) {
        if (remembered) connectError = error.message;
      } else {
        console.error('Assistant forget failed unexpectedly.', {
          provider,
          errorClass: error instanceof Error ? error.name : typeof error,
        });
        connectError = 'Could not forget this key. Try again.';
      }
    }
    await announceVaultSessionState();
    if (state.organization?.status === 'on') await useOrganization();
    host.notify();
  }

  /** Chooses a model while keeping workspace and own-key preferences separate. */
  function chooseModel(id: string): void {
    if (state.disposed || state.connection.state !== 'connected') return;
    const connection = state.connection;
    const trimmed = id.trim();
    if (
      !trimmed ||
      trimmed === connection.model ||
      (connection.organization && !connection.models.some((model) => model.id === trimmed))
    )
      return;
    host.stop();
    const models = connection.models.some((entry) => entry.id === trimmed)
      ? connection.models
      : [...connection.models, { id: trimmed, label: trimmed, tested: false }];
    state.connection = { ...state.connection, models, model: trimmed };
    state.conversationModel = { provider: state.connection.key.provider, model: trimmed };
    if (state.connection.organization && deps.organization && organizationConfig) {
      const provider = modelProvider(organizationConfig, trimmed);
      if (!provider) return;
      organizationChoices.set(deps.organization.host, trimmed);
      writeOrganizationModel(deps.organization.host, trimmed);
      state.activeClient = createProxyClient(provider, deps.organization.transport);
      state.connection = { ...state.connection, key: { provider, label: '', remembered: false } };
      state.conversationModel = { provider, model: trimmed };
    } else {
      lastChoice = { provider: state.connection.key.provider, model: trimmed };
      writeModelChoice(state.connection.key.provider, trimmed);
    }
    host.resetConversationForSwitch(
      state.connection.key.provider,
      trimmed,
      state.transcript.entries.length > 0,
    );
    host.notify();
  }

  async function discardRejectedKey(provider: ProviderId): Promise<void> {
    state.activeClient = null;
    state.connection = noneConnection;
    if (lastChoice?.provider === provider) lastChoice = null;
    try {
      await forgetKey(provider);
    } catch (error) {
      // The live key is cleared even when persisted storage is unavailable.
      if (!(error instanceof KeyStorageError)) throw error;
    }
    await announceVaultSessionState();
  }
  return {
    restore,
    useOrganization,
    connect,
    clearConnectError,
    forget,
    chooseModel,
    refreshUsage,
    sharingAllowed,
    discardRejectedKey,
    read: () => ({ restoring, connectError }),
  };
}
