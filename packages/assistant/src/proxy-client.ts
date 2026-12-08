/** Declares the organization proxy client for the client implementation lane. */
import type { ModelClient } from './model-client';
import type { OrganizationProvider, ProxyTransport } from './proxy-wire';

/** Builds a provider client using the server's organization key.
 * @throws {Error} Until the proxy client is implemented.
 */
export function createProxyClient(
  _provider: OrganizationProvider,
  _transport: ProxyTransport,
): ModelClient {
  throw new Error('not implemented');
}
