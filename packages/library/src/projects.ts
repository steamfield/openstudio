/** The filing catalogue is independent of both chart bodies and edit history. */
import { isChartId } from './chart-id';
import type { ChartPerson } from './chart-person';
import { ForbiddenError } from './errors';

/** Virtual destination for copies opened from the sample gallery. */
export const EXAMPLES_ID = 'examples';

/** A workspace group, distinct from a serialized StudioProject. */
export interface LibraryProject {
  id: string;
  name: string;
  note: string;
  archived: boolean;
  createdAt: number;
  createdBy?: ChartPerson;
  visibility: 'workspace';
}

/** A library's durable filing metadata, keyed by chart id for fast listing. */
export interface ProjectCatalogue {
  projects: LibraryProject[];
  assignments: Record<string, string>;
}

/** A server-supplied identity, never read from an HTTP request body. */
export interface ProjectActor {
  person: ChartPerson;
  admin: boolean;
}

/** Rejected project input or a destination that no longer exists. */
export class ProjectError extends Error {
  override name = 'ProjectError';
}

/** Fields an author can change without replacing the project identity. */
export type ProjectPatch = Partial<Pick<LibraryProject, 'name' | 'note' | 'archived'>>;

/** Each mutation commits one catalogue change. Only the server supplies the actor. */
export interface ProjectStore {
  list(): Promise<LibraryProject[]>;
  create(input: { name: string; note?: string }, actor?: ProjectActor): Promise<LibraryProject>;
  update(id: string, patch: ProjectPatch, actor?: ProjectActor): Promise<LibraryProject>;
  /** Returns an opaque single-use receipt for this store session. */
  remove(id: string, actor?: ProjectActor): Promise<string>;
  /** Restores the same project. The caller decides which charts are still safe to move back. */
  restore(receipt: string, actor?: ProjectActor): Promise<LibraryProject>;
  /** Undo checks the current filing and may restore the last archived assignment. */
  move(chartId: string, projectId: string | null, undoFrom?: string | null): Promise<void>;
}

/** Transactions supply a private draft and check chart existence before a move. */
export interface CatalogueStorage {
  read(): Promise<ProjectCatalogue>;
  change<T>(edit: (draft: ProjectCatalogue) => T, chartId?: string): Promise<T>;
}

function clean(value: unknown, field: string, max: number) {
  if (typeof value !== 'string' || /[\r\n]/.test(value) || value.trim().length > max)
    throw new ProjectError(`Use one line of up to ${max} characters for the project ${field}.`);
  return value.trim();
}

function uniqueName(projects: LibraryProject[], name: string, id?: string) {
  const trimmed = clean(name, 'name', 120);
  if (!trimmed) throw new ProjectError('Enter a project name.');
  const conflict = projects.find(
    (p) => p.id !== id && p.name.toLowerCase() === trimmed.toLowerCase(),
  );
  if (conflict) throw new ProjectError(`A project named ${conflict.name} already exists.`);
  return trimmed;
}

function findProject(catalogue: ProjectCatalogue, id: string, actor?: ProjectActor) {
  const project = catalogue.projects.find((p) => p.id === id);
  if (!project) throw new ProjectError('This project no longer exists.');
  if (actor && !actor.admin && project.createdBy?.id !== actor.person.id)
    throw new ForbiddenError('Only the project creator or an admin can change this project.');
  return project;
}

/**
 * Applies the same naming, membership and ownership rules in every storage adapter.
 * @throws ProjectError for invalid project input or a missing destination.
 * @throws ForbiddenError when a member changes another member's project.
 */
export function createProjectStore(
  storage: CatalogueStorage,
  now: () => number = Date.now,
): ProjectStore {
  // Undo lives only as long as the session. Never accept a replacement owner or id from a client.
  const removed = new Map<string, LibraryProject>();
  const receiptLimit = 64;
  // Undo may return a chart to an archive without changing its owner's archive setting.
  // Only the last assignment observed in this session can authorize that return.
  const previous = new Map<string, string>();
  function remember(id: string, old: string | undefined) {
    previous.delete(id);
    if (old) previous.set(id, old);
    const oldest = previous.keys().next().value;
    if (previous.size > 10000 && oldest !== undefined) previous.delete(oldest);
  }
  return {
    async list() {
      const { projects } = await storage.read();
      return structuredClone(projects).sort((a, b) => a.name.localeCompare(b.name, 'en'));
    },
    async create(input, actor) {
      return storage.change((catalogue) => {
        const project: LibraryProject = {
          id: crypto.randomUUID(),
          name: uniqueName(catalogue.projects, input?.name),
          note: clean(input.note === undefined ? '' : input.note, 'note', 500),
          createdAt: now(),
          archived: false,
          visibility: 'workspace',
          ...(actor && { createdBy: structuredClone(actor.person) }),
        };
        catalogue.projects.push(project);
        return structuredClone(project);
      });
    },
    async update(id, patch, actor) {
      return storage.change((catalogue) => {
        const project = findProject(catalogue, id, actor);
        if (
          !patch ||
          typeof patch !== 'object' ||
          !Object.keys(patch).length ||
          Object.keys(patch).some((key) => !['name', 'note', 'archived'].includes(key))
        )
          throw new ProjectError('Choose a project name, note or archive setting to change.');
        if ('name' in patch) project.name = uniqueName(catalogue.projects, patch.name ?? '', id);
        if ('note' in patch) project.note = clean(patch.note, 'note', 500);
        if ('archived' in patch) {
          if (typeof patch.archived !== 'boolean')
            throw new ProjectError('Choose whether to archive this project.');
          project.archived = patch.archived;
        }
        return structuredClone(project);
      });
    },
    async remove(id, actor) {
      const receipt = crypto.randomUUID();
      const members: string[] = [];
      const project = await storage.change((catalogue) => {
        const original = findProject(catalogue, id, actor);
        catalogue.projects = catalogue.projects.filter((p) => p.id !== id);
        for (const [chart, target] of Object.entries(catalogue.assignments))
          if (target === id) {
            members.push(chart);
            delete catalogue.assignments[chart];
          }
        return original;
      });
      for (const chart of members) remember(chart, id);
      removed.set(receipt, project);
      const oldest = removed.keys().next().value;
      if (removed.size > receiptLimit && oldest) removed.delete(oldest);
      return receipt;
    },
    async restore(receipt, actor) {
      const original = removed.get(receipt);
      if (!original) throw new ProjectError('This project can no longer be restored.');
      if (actor && !actor.admin && original.createdBy?.id !== actor.person.id)
        throw new ForbiddenError('Only the project creator or an admin can restore this project.');
      await storage.change((catalogue) => {
        if (catalogue.projects.some((p) => p.id === original.id) || !removed.has(receipt))
          throw new ProjectError('This project has already been restored.');
        uniqueName(catalogue.projects, original.name);
        catalogue.projects.push(structuredClone(original));
      });
      removed.delete(receipt);
      return structuredClone(original);
    },
    async move(chartId, projectId, undoFrom) {
      if (typeof chartId !== 'string' || !isChartId(chartId))
        throw new ProjectError('Choose a valid chart id.');
      const from = await storage.change((catalogue) => {
        const current = Object.hasOwn(catalogue.assignments, chartId)
          ? catalogue.assignments[chartId]
          : undefined;
        if (undoFrom !== undefined && (current ?? null) !== undoFrom)
          throw new ProjectError('This chart has moved again.');
        if (projectId === null) delete catalogue.assignments[chartId];
        else {
          if (
            projectId !== EXAMPLES_ID &&
            findProject(catalogue, projectId).archived &&
            (undoFrom === undefined || previous.get(chartId) !== projectId)
          )
            throw new ProjectError('Unarchive this project before moving charts into it.');
          catalogue.assignments[chartId] = projectId;
        }
        return current;
      }, chartId);
      remember(chartId, from);
    },
  };
}
