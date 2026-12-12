/** The per-token registries behind the local and accounts server commands: providers, servers, routes and signed-in sessions. */
import type { FakeProvider } from './fake-provider';
import type { AccountSession, LocalServer } from './local-server-process';

export const providers = new Map<string, FakeProvider>();
export const servers = new Map<string, LocalServer>();
export const routes = new Map<string, LocalServer>();
export const pageRequests = new WeakSet<object>();
export const requestServers = new WeakMap<object, LocalServer>();
export const sessions = new Map<string, Map<string, AccountSession[]>>();
export const memberSessions = new Map<string, Map<string, Promise<AccountSession>>>();
export const agentTokens = new Map<string, Map<string, Promise<string>>>();

export function serverFor(token: string): LocalServer {
  const server = servers.get(token);
  if (!server) throw new Error('No local test server owns this token. Start it first.');
  return server;
}
