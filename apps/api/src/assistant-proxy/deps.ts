/** Defines the injected credential and provider boundary used by the assistant routes. */
import type { ModelClient } from '@openstudio/assistant/model-client';
import type { OrganizationProvider } from '@openstudio/assistant/proxy-wire';
import type { Keyring } from './keyring';

/** The assistant services shared by an accounts server. */
export interface AssistantDeps {
  keyring: Keyring;
  /** Connects a provider adapter without retaining the supplied credential.
   * @throws {Error} Propagates provider construction failures.
   */
  connect(provider: OrganizationProvider, key: string): Promise<ModelClient>;
}
