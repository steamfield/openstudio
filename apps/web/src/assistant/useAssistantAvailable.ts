import {
  isOrganizationAssistant,
  type OrganizationAssistant,
} from '@openstudio/assistant/proxy-wire';
import { useEffect, useState } from 'react';
import { useAccountsApi } from '../accounts/use-account';
import { useKeyPresent } from './key-present';

/** Check workspace policy without loading the assistant or connecting to a model. */
export function useAssistantAvailable() {
  const personal = useKeyPresent();
  const api = useAccountsApi();
  const [policy, setPolicy] = useState<OrganizationAssistant>();
  useEffect(() => {
    let active = true;
    async function read() {
      if (!api) return;
      try {
        const config = await api.assistantConfig();
        if (!isOrganizationAssistant(config)) throw new Error('Invalid assistant settings.');
        if (active) setPolicy(config);
      } catch (cause) {
        if (active) console.warn('Could not check workspace assistant availability.', cause);
      }
    }
    void read();
    return () => {
      active = false;
    };
  }, [api]);
  return api
    ? !!policy && ((policy.enabled && policy.models.length > 0) || (personal && policy.ownKeys))
    : personal;
}

