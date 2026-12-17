import { operations } from '../operations/registry';
import type { AnyOperationDef, OperationName } from '../operations/types';
import type { JsonSchema, ToolSpecs } from './json-schema';
import { TOOL_SPECS } from './tool-specs/index';

/**
 * Builds the assistant's tool list from the operation registry and the
 * opt-in tool specifications in `tool-specs/`.
 */

const DOCUMENT_AREA = 'document';

/** One operation exposed to the assistant model as a callable tool. */
export interface AssistantTool {
  /** Tool identifier sent to providers (`axis.setTitle` becomes `axis_setTitle`). */
  name: string;
  /** Registered operation invoked when the model calls this tool. */
  operation: OperationName;
  /** One or two sentences describing what the tool does for the model. */
  description: string;
  /** Inline JSON Schema 2020-12 describing the input `parse` accepts. */
  input: JsonSchema;
}

/**
 * Operations deliberately excluded from the assistant tool list:
 * - Publishing (`publish.applyFix`, `published.*`): the assistant never publishes or edits published settings.
 * - Source data editing and preparation (`data.editSource`, `data.replaceData`, `data.setCells`,
 *   `data.insertRows`, `data.deleteRows`, `data.addColumn`, `data.deleteColumn`, `data.transpose`,
 *   `data.setHeaderRow`, `data.setPreparation`): the assistant never edits raw source cells or restructures source tables.
 * - Raw spec replacement (`replaceSpec` in the document area): bypasses per-area structured operations.
 * - Direct canvas geometry edits (`canvas.edit`): requires interactive pointer drag coordinates.
 * - Library theme application (`theme.apply`): requires a library theme object the model does not hold.
 * - Geography upload (`map.uploadGeography`): requires a file the model does not hold.
 * - Region names (`map.setRegionNames`): applies only to a map the person uploaded.
 */
export const WONT_EXPOSE: readonly OperationName[] = [
  'publish.applyFix',
  'published.setColumns',
  'published.setGetTheData',
  'published.turnOffGetTheData',
  'data.editSource',
  'data.replaceData',
  'data.importOpenData',
  'data.setCells',
  'data.insertRows',
  'data.deleteRows',
  'data.addColumn',
  'data.deleteColumn',
  'data.transpose',
  'data.setHeaderRow',
  'data.setPreparation',
  `${DOCUMENT_AREA}.replaceSpec`,
  'canvas.edit',
  'theme.apply',
  'map.uploadGeography',
  'map.setRegionNames',
];

/**
 * Converts a registered operation name into a provider-safe tool name by
 * replacing each `.` with `_`.
 * @throws {Error} Never.
 */
export function toolName(operation: OperationName): string {
  return operation.replaceAll('.', '_');
}

/**
 * Returns the assistant tools for operations in `registry` that have a spec in
 * `specs`, preserving `registry` order.
 * @throws {Error} Naming the operation when `specs` contains an operation not in `registry`.
 */
export function assistantTools(
  registry: Readonly<Record<OperationName, AnyOperationDef>> = operations,
  specs: ToolSpecs = TOOL_SPECS,
): AssistantTool[] {
  for (const [name, spec] of Object.entries(specs)) {
    if (spec !== undefined && !Object.hasOwn(registry, name))
      throw new Error(`Tool spec names unknown operation "${name}".`);
  }
  const tools: AssistantTool[] = [];
  for (const definition of Object.values(registry)) {
    const spec = Object.hasOwn(specs, definition.name) ? specs[definition.name] : undefined;
    if (spec === undefined) continue;
    tools.push({
      name: toolName(definition.name),
      operation: definition.name,
      description: spec.description,
      input: spec.input,
    });
  }
  return tools;
}

/**
 * Operations the editor's assistant does not offer yet because the editor has no control that
 * shows them and redoes them by hand. Agents over MCP still call them. An operation leaves the set
 * in the commit that adds its hand-editable control row; every map operation has one now.
 */
export const PENDING_CONTROLS: ReadonlySet<OperationName> = new Set<OperationName>([
  'social.setNoteOffset',
  'social.setLegendPosition',
  'social.reset',
]);

/**
 * The tools the editor's assistant offers: {@link assistantTools} without the operations in
 * {@link PENDING_CONTROLS}, so every change it makes has a control the author can see.
 * @throws {Error} As {@link assistantTools} does.
 */
export function editorAssistantTools(): AssistantTool[] {
  return assistantTools().filter((tool) => !PENDING_CONTROLS.has(tool.operation));
}

/**
 * Resolves a provider tool name back to its registered operation name, or
 * `undefined` if `name` is not in `tools`.
 * @throws {Error} Never.
 */
export function toolOperation(
  name: string,
  tools: readonly AssistantTool[],
): OperationName | undefined {
  return tools.find((tool) => tool.name === name)?.operation;
}
