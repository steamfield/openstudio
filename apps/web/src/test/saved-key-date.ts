/** Reads the saved OpenRouter timestamp from the server for exact row assertions. */

import type { accountsServer } from './local-server';

export async function savedKeyDate(server: Awaited<ReturnType<typeof accountsServer>>) {
  const { status, body } = await server.as(server.accounts.admin.email).request('/admin/assistant');
  if (
    status !== 200 ||
    !body ||
    typeof body !== 'object' ||
    !('keys' in body) ||
    !Array.isArray(body.keys)
  )
    throw new Error('Expected assistant settings with saved keys.');
  const key = body.keys.find((key) => key.provider === 'openrouter');
  if (!key || typeof key.updatedAt !== 'number')
    throw new Error('Expected the saved OpenRouter timestamp.');
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(new Date(key.updatedAt).getFullYear() === new Date().getFullYear()
      ? {}
      : { year: 'numeric' }),
  }).format(key.updatedAt);
}
