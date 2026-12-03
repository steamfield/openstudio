import { isPlainObject } from '@openstudio/core/project-format/fields';

/** Use the already parsed modern envelope; legacy calls carry only their user agent. */
export function clientName(request: Request, body?: unknown): string {
  const info = modernInfo(body);
  if (info) {
    if (typeof info.title === 'string' && info.title.trim()) return displayName(info.title);
    if (typeof info.name === 'string' && info.name.trim()) return displayName(info.name);
  }
  return request.headers.get('user-agent')?.startsWith('claude-code/') ? 'Claude Code' : 'An agent';
}

function modernInfo(body: unknown): Record<string, unknown> | undefined {
  if (!isPlainObject(body) || !isPlainObject(body.params) || !isPlainObject(body.params._meta))
    return;
  const info = body.params._meta['io.modelcontextprotocol/clientInfo'];
  return isPlainObject(info) ? info : undefined;
}

function displayName(value: string): string {
  const name = value.replace(/\s+/g, ' ').trim();
  return name.length > 60 ? `${name.slice(0, 60)}…` : name;
}
