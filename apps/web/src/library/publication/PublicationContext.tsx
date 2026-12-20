/**
 * Hands the accounts library's publication state to the rows that show it. Browser and folder
 * libraries have no provider, so their rows show nothing about publishing.
 */
import type { ChartMeta } from '@openstudio/library/types';
import { createContext, type ReactNode, useContext } from 'react';
import type { AccountsApi } from '../../accounts/api';
import { type Publications, usePublications } from './usePublications';

const PublicationContext = createContext<Publications | null>(null);

interface ProviderProps {
  charts: ChartMeta[] | null;
  children: ReactNode;
}

function AccountsPublications({ api, charts, children }: ProviderProps & { api: AccountsApi }) {
  const publications = usePublications(api, charts);
  return <PublicationContext.Provider value={publications}>{children}</PublicationContext.Provider>;
}

/** Reads publication state for `charts` and shares it below; without an accounts api it adds nothing. */
export function PublicationProvider({
  api,
  ...props
}: ProviderProps & { api: AccountsApi | null }) {
  return api ? <AccountsPublications api={api} {...props} /> : props.children;
}

/** The library's publication state, or null outside an accounts library. */
export function usePublicationContext(): Publications | null {
  return useContext(PublicationContext);
}
