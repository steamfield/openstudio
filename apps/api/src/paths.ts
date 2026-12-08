/** Shared API path boundaries and the unauthenticated health probe path. */

/** The health probe is available without editor or API credentials. */
export const HEALTH_PATH = '/_studio/v1/health';

/** Matches the Studio API root and its descendants. */
export function studioPath(path: string): boolean {
  return path === '/_studio' || path.startsWith('/_studio/');
}

/** Matches the MCP root and its descendants. */
export function mcpPath(path: string): boolean {
  return path === '/mcp' || path.startsWith('/mcp/');
}

/** Matches either API, whose credentials are checked separately from editor cookies. */
export function apiPath(path: string): boolean {
  return studioPath(path) || mcpPath(path);
}
