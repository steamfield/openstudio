/**
 * Adapts the served project resources to the project store contract. The server decides who the
 * actor is, so the actor argument is never sent.
 */
import type { LibraryProject, ProjectStore } from './projects';

/** The authenticated request and JSON reader shared with the chart store. */
export interface ProjectRequests {
  request(path: string, init?: RequestInit): Promise<Response>;
  readJson<T>(response: Response): Promise<T>;
}

function jsonBody(method: string, value: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  };
}

/**
 * Creates a project store over `/projects` and `/charts/{id}/project`.
 * Methods reject with ProjectError, ForbiddenError, ChartNotFoundError and the other typed
 * refusals that the served request reconstructs from the server's error envelope.
 */
export function createHttpProjects({ request, readJson }: ProjectRequests): ProjectStore {
  const projectPath = (id: string) => `/projects/${encodeURIComponent(id)}`;
  return {
    async list() {
      const { projects } = await readJson<{ projects: LibraryProject[] }>(
        await request('/projects'),
      );
      return projects;
    },
    async create(input) {
      return readJson<LibraryProject>(await request('/projects', jsonBody('POST', input)));
    },
    async update(id, patch) {
      return readJson<LibraryProject>(await request(projectPath(id), jsonBody('PATCH', patch)));
    },
    async remove(id) {
      const { receipt } = await readJson<{ receipt: string }>(
        await request(projectPath(id), { method: 'DELETE' }),
      );
      return receipt;
    },
    async restore(receipt) {
      return readJson<LibraryProject>(
        await request('/projects/restore', jsonBody('POST', { receipt })),
      );
    },
    async move(chartId, projectId, undoFrom) {
      await request(
        `/charts/${encodeURIComponent(chartId)}/project`,
        jsonBody('PUT', { projectId, undoFrom }),
      );
    },
  };
}
