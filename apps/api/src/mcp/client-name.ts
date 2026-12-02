import { isPlainObject } from '@openstudio/core/project-format/fields';

/** Use the already parsed modern envelope; legacy calls carry only their user agent. */
export function clientName(request: Request, body?: unknown): string {
  const info = modernInfo(body);
  if (info) {
    if (typeof info.title === 'string' && info.title.trim()) return info.title.trim();
    if (typeof info.name === 'string' && info.name.trim()) return info.name.trim();
  }
  return request.headers.get('user-agent')?.startsWith('claude-code/') ? 'Claude Code' : 'An agent';
}

function modernInfo(body: unknown): Record<string, unknown> | undefined {
  if (!isPlainObject(body) || !isPlainObject(body.params) || !isPlainObject(body.params._meta))
    return;
  const info = body.params._meta['io.modelcontextprotocol/clientInfo'];
  return isPlainObject(info) ? info : undefined;
}
