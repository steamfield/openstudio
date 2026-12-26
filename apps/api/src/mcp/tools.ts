/** Publishes the MCP tool descriptions, input schemas and handlers. */

import { z } from '@hono/zod-openapi';
import {
  AGGREGATES,
  ANALYTICS,
  ARITHMETIC,
  TIME_UNITS,
} from '@openstudio/core/assistant/compute-schema';
import { CHART_TYPE_METADATA } from '@openstudio/core/chart-types/metadata';
import { BUNDLED_GEOGRAPHY_IDS } from '@openstudio/core/geography/types';
import { isPlainObject, isPlainObjectList } from '@openstudio/core/project-format/fields';
import { CHART_ID_PATTERN } from '@openstudio/library/chart-id';
import { changeChart } from './change-tools';
import { CHART_ID_DESCRIPTION, INVALID_CHART_ID } from './chart-target';
import { listCharts, listChartTypes, readChart } from './chart-tools';
import {
  columnarProblem,
  DATA_SOURCE_MESSAGE,
  QUERY_METADATA,
  REPLACEMENT_SOURCE_MESSAGE,
  suppliesOneSource,
  suppliesReplacement,
} from './columnar';
import { createChart } from './create-chart';
import { duplicateChart } from './duplicate-chart';
import {
  checkChart,
  computeChartRows,
  operations,
  renderChart,
  renderInput,
} from './inspect-tools';
import { listOperations } from './list-operations';
import { operationAreas, unknownAreaMessage } from './operation-areas';
import { PROJECT_NAME_DESCRIPTION } from './project-filing';
import {
  createProject,
  deleteProject,
  listProjects,
  moveCharts,
  updateProject,
} from './project-tools';
import { queryInput } from './query-input';
import { replaceData } from './replace-data';
import { cellProblem, KEYED_ROWS_MESSAGE } from './rows-csv';
import type { McpTool } from './run';

const target = {
  id: z.string().optional().describe(CHART_ID_DESCRIPTION),
};
const write = {
  ...target,
  revision: z.number().int().positive().optional().describe('Refuse if this revision has changed.'),
  image: z.boolean().optional().describe('Include a PNG with the report (default true).'),
};
const newChartId = z.string().regex(CHART_ID_PATTERN, INVALID_CHART_ID).optional();
const dataSources = (message: string) => ({
  csv: z.string().optional().describe(`CSV text with a header row. ${message}`),
  // Array rows, such as an OpenData result's, fail one issue with a conversion example rather than
  // one issue per row; keyed rows pass to the precise element schema, which is the published shape.
  rows: z
    .preprocess(
      (value, ctx) => {
        if (!Array.isArray(value)) return value;
        const message = isPlainObjectList(value) ? cellProblem(value) : KEYED_ROWS_MESSAGE;
        if (message) {
          ctx.addIssue({ code: 'custom', message });
          return z.NEVER;
        }
        return value;
      },
      z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))),
    )
    .optional()
    .describe(`Rows keyed by column name. ${message}`),
  // One issue with a correction for the whole result, so a ragged or truncated result of thousands
  // of rows answers in one sentence; the inner schema is the published shape.
  columnar: z
    .preprocess(
      (value, ctx) => {
        const message = columnarProblem(value);
        if (message) {
          ctx.addIssue({ code: 'custom', message });
          return z.NEVER;
        }
        return value;
      },
      z.strictObject({
        ...Object.fromEntries(QUERY_METADATA.map((key) => [key, z.unknown().optional()])),
        columns: z.array(z.string()),
        rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))),
        types: z.array(z.string()).optional(),
        row_count: z.number().int().nonnegative().optional(),
        rowCount: z.number().int().nonnegative().optional(),
        truncated: z.boolean().optional(),
        warnings: z.array(z.string()).optional(),
      }),
    )
    .optional()
    .describe(
      `An OpenData query_sql result passed unchanged: columns, array rows in column order, and its types, rowCount and truncated. Integer years in year columns become dates. At most 20,000 complete rows. ${message}`,
    ),
});
const origin = queryInput
  .optional()
  .describe(
    'The query behind the rows, such as the SQL sent to query_sql. Send it whenever the rows came from one, so the author can see and rerun it. It is saved in the chart file, and embeds leave it out.',
  );
const sort = z.strictObject({ field: z.string(), order: z.enum(['ascending', 'descending']) });
const names = z.array(z.string());
const assignment = z.strictObject(
  Object.fromEntries(
    CHART_TYPE_METADATA.flatMap(({ roles }) => roles.map(({ id }) => [id, names.optional()])),
  ),
);
const summary = z.array(
  z.strictObject({ op: z.enum(AGGREGATES), field: z.string(), as: z.string() }),
);
const transform = z.union([
  z.strictObject({
    filter: z
      .record(z.string(), z.unknown())
      .describe(
        'A field with one comparison (equal, lt, lte, gt, gte, range, oneOf, valid), or and/or/not predicates.',
      ),
  }),
  z.strictObject({
    calculate: z.strictObject({
      op: z.enum(ARITHMETIC),
      field: z.string(),
      field2: z.string().optional(),
      value: z.number().optional(),
    }),
    as: z.string(),
  }),
  z.strictObject({ aggregate: summary, groupby: names }),
  z.strictObject({ joinaggregate: summary, groupby: names.optional() }),
  z.strictObject({
    window: z.array(
      z.strictObject({
        op: z.enum(ANALYTICS),
        field: z.string(),
        as: z.string(),
        offset: z.number().int().nonnegative().optional(),
      }),
    ),
    sort: z.array(sort.extend({ order: z.enum(['ascending', 'descending']).optional() })),
    groupby: names.optional(),
  }),
  z.strictObject({ timeUnit: z.enum(TIME_UNITS), field: z.string(), as: z.string() }),
  z.strictObject({
    bin: z.union([
      z.literal(true),
      z.strictObject({
        step: z.number().positive().optional(),
        maxbins: z.number().int().positive().optional(),
        nice: z.boolean().optional(),
        extent: z.array(z.number()).length(2).optional(),
        scaleType: z.enum(['linear', 'log']).optional(),
      }),
    ]),
    field: z.string(),
    as: z.union([z.string(), z.array(z.string()).length(2)]),
  }),
  z.strictObject({
    downsample: z
      .strictObject({
        points: z.number().int().min(3),
        x: z.string().min(1),
        y: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
        groupby: names.optional(),
      })
      .describe(
        'Preview a dense line with LTTB sampling. Choose about 250–500 points per series, then use recipe.derive to keep the transform.',
      ),
  }),
  z.strictObject({ fold: names, as: z.array(z.string()).length(2).optional() }),
]);

/** Tools offered by the server in discovery order. */
export const MCP_TOOLS: readonly McpTool[] = [
  {
    name: 'list_chart_types',
    description:
      'List the available chart types in gallery order, with what each is for. Use this before choosing a type for a new chart or changing an existing chart.',
    inputSchema: z.strictObject({}),
    handler: listChartTypes,
  },
  {
    name: 'list_charts',
    description:
      'List live charts in the folder, filtering by title or id and optionally by project. Returns chart ids, metadata and the project each filed chart is in, so you can choose a chart to read, edit or move.',
    inputSchema: z.strictObject({
      query: z.string().optional(),
      projectId: z.string().optional().describe('A project id from list_projects.'),
    }),
    handler: listCharts,
  },
  {
    name: 'read_chart',
    description:
      'Read the chart ID, revision, theme, settings, columns, prepared rows, recipe, publication scope and editor link before editing. Row samples exclude identity and hidden values. Supply stepId to read just one sequence destination and its referenced notes.',
    inputSchema: z.strictObject({
      ...target,
      stepId: z.string().min(1).optional(),
      annual: z
        .boolean()
        .optional()
        .describe(
          'For annual line charts only, check each series for missing years between observations. Omit stepId.',
        ),
    }),
    handler: readChart,
  },
  {
    name: 'create_chart',
    description: `Create a chart from csv, rows, an OpenData columnar result or an OpenChart spec, keeping the spec’s type or suggesting one for data unless you name a type. Pass value to choose the number column it plots, or assignment to plot several, and operations to set its text and style before it is saved, so one call makes a finished chart. Returns the id, editor link, revision and report, plus the file path and page markup when available. A choropleth map (colors regions by a value) and a symbol map (sized points placed by latitude and longitude columns or by place) both need geography, the boundary set they match places to or draw on: ${BUNDLED_GEOGRAPHY_IDS.join(', ')}.`,
    inputSchema: z
      .strictObject({
        ...dataSources(DATA_SOURCE_MESSAGE),
        id: newChartId.describe(
          'New chart id, 1 to 64 letters, digits or hyphens. Omit to generate one.',
        ),
        // A record schema drops __proto__ before the importer can refuse it.
        spec: z
          .unknown()
          .refine(isPlainObject, 'Supply one OpenChart spec as an object.')
          .meta({ type: 'object' })
          .optional()
          .describe(`An OpenChart spec with inline data. ${DATA_SOURCE_MESSAGE}`),
        type: z.enum(CHART_TYPE_METADATA.map(({ id }) => id)).optional(),
        value: z
          .string()
          .optional()
          .describe(
            'The number column to plot, exactly as the data names it. Omit it only when there is one.',
          ),
        assignment: assignment
          .optional()
          .describe(
            'The columns for each role of the named type, as list_chart_types gives them, such as {"labels":["state"],"values":["price_2019","price_2025"]} for wide data. Needs type; replaces value.',
          ),
        geography: z
          .enum(BUNDLED_GEOGRAPHY_IDS)
          .optional()
          .describe(
            'The boundary set a choropleth matches its places to or a symbol map draws on, even when it places points by coordinates; required for those two types, ignored for others.',
          ),
        origin,
        title: z.string().optional(),
        operations: operations
          .optional()
          .describe(
            'Calls applied in order to the new chart after its type, value and title, as for change_chart. A refused call saves nothing. To plot several columns, send type and assignment.',
          ),
        project: z.string().optional().describe(PROJECT_NAME_DESCRIPTION),
        image: z.boolean().optional(),
        open: z
          .boolean()
          .optional()
          .describe('Ask a visible editor tab to open the chart (default true).'),
      })
      .refine(suppliesOneSource, { message: DATA_SOURCE_MESSAGE }),
    handler: createChart,
  },
  {
    name: 'change_chart',
    description:
      'Apply operation calls in order as one all-or-nothing chart change. A change to a part a person set is refused until accept names it. Sequence changes require id and revision from read_chart. Use list_operations for the allowed calls, with names for the inputs of the ones you need, and check_chart to preview the change before saving.',
    inputSchema: z.strictObject({
      ...write,
      operations,
      accept: names
        .optional()
        .describe(
          'Parts a person set that they asked you to change, such as ["title"]. A refusal names them. Never send it unasked.',
        ),
    }),
    handler: changeChart,
  },
  {
    name: 'duplicate_chart',
    description:
      "Copy a chart at the revision read_chart returned, optionally naming the copy with newId and applying operations to it alone. Returns both charts' IDs, revisions and links, plus the copy's file and page line when available. Without a project name the copy stays in the source’s active project.",
    inputSchema: z.strictObject({
      id: z.string().describe('The source chart ID from list_charts or read_chart.'),
      newId: newChartId.describe('The copy’s id. Omit to generate one.'),
      revision: z
        .number()
        .int()
        .positive()
        .describe('The source revision from read_chart. Refused if the chart has changed since.'),
      operations: operations
        .optional()
        .describe('Calls applied to the copy, as for change_chart. Omit for an exact copy.'),
      project: z.string().optional().describe(PROJECT_NAME_DESCRIPTION),
      image: write.image,
    }),
    handler: duplicateChart,
  },
  {
    name: 'replace_data',
    description:
      'Replace source data with CSV text, rows or an OpenData columnar result. Preview before saving to review column choices, publication and playback. Preview and confirmation require id and revision from read_chart. Routine updates save directly.',
    inputSchema: z
      .strictObject({
        ...write,
        ...dataSources(REPLACEMENT_SOURCE_MESSAGE),
        origin,
        mapping: z
          .record(z.string(), z.string())
          .optional()
          .describe('Existing field to incoming heading. Omit for matching names.'),
        keepExtra: names.optional().describe('Extra incoming headings to retain in Data.'),
        renameMapped: names
          .optional()
          .describe('Existing fields to rename to their mapped incoming headings.'),
        preview: z
          .boolean()
          .optional()
          .describe('Return a review and consequence codes without saving. Omit accept.'),
        accept: names
          .optional()
          .describe(
            'Confirm exactly the current consequence codes with the reviewed data and choices, plus any parts a person set that they asked you to change. Omit preview.',
          ),
      })
      .refine(suppliesReplacement, { message: REPLACEMENT_SOURCE_MESSAGE }),
    handler: replaceData,
  },
  {
    name: 'list_operations',
    description:
      'List the operations an agent may apply. With no arguments it is a short index of names by area. Pass names, or an area, for full descriptions and input schemas. Use these to build the operations of create_chart, change_chart, duplicate_chart and check_chart.',
    inputSchema: z.strictObject({
      area: z
        .enum(operationAreas(), { error: (issue) => unknownAreaMessage(issue.input) })
        .optional()
        .describe(
          'One area, such as text for the title, subtitle, source credit, byline or notes, or axis for axes. Do not send it with names.',
        ),
      names: names
        .optional()
        .describe(
          'Operation names from the index, such as ["text.set", "colors.setHighlight"], for just those entries. Do not send it with area.',
        ),
    }),
    handler: listOperations,
  },
  {
    name: 'compute_rows',
    description:
      'Compute summaries or derived values from prepared chart rows without changing the chart. Transforms run in order, then sorting and projection; returns at most 50 rows and 20 columns plus the total row count, with identity and hidden columns withheld.',
    inputSchema: z.strictObject({
      ...target,
      table: z.enum(['rows', 'points']).optional(),
      transforms: z.array(transform),
      sort: z.array(sort).optional(),
      columns: z.array(z.string()).optional(),
      limit: z.number().int().positive().optional(),
    }),
    handler: computeChartRows,
  },
  {
    name: 'check_chart',
    description:
      'Check chart size and Phone (320 px wide, automatic or authored height). Reports layout inputs, SVG bounds, PNG pixels and font substitutions when available. Supply id and revision together to pin a check, preview unsaved operations or check a settled sequence step by stepId. Step output is SVG only.',
    inputSchema: z.strictObject({
      ...target,
      revision: write.revision,
      stepId: z.string().min(1).optional(),
      operations: operations.optional(),
    }),
    handler: checkChart,
  },
  {
    name: 'render_chart',
    description:
      'Render a chart, table or map as PNG (default) or SVG, at a size preset or explicit dimensions in light or dark mode. Use PNG to judge the picture and SVG for exact inspection; PNG output always has a long edge of at most 1,568 px, including at explicit dimensions. For a settled sequence SVG supply id, revision and stepId, optionally with proposed operations to preview without saving.',
    inputSchema: renderInput,
    handler: renderChart,
  },
  {
    name: 'list_projects',
    description:
      'List the projects that group charts in the library, with each id, name, note, whether it is archived and how many live charts it holds. Use it to choose where to file a chart or which project to list with list_charts.',
    inputSchema: z.strictObject({
      offset: z
        .number()
        .int()
        .nonnegative()
        .optional()
        .describe('Number of projects to skip, from the previous page.'),
    }),
    handler: listProjects,
  },
  {
    name: 'create_project',
    description:
      'Create an empty project with a unique name and an optional note. Returns its id for move_charts and list_charts.',
    inputSchema: z.strictObject({
      name: z.string().describe('One line of up to 120 characters, unique ignoring case.'),
      note: z.string().optional().describe('One line of up to 500 characters.'),
    }),
    handler: createProject,
  },
  {
    name: 'update_project',
    description:
      'Rename a project, change its note, or archive or unarchive it. Omitted fields stay as they are; archiving keeps its charts filed but stops new charts being moved in.',
    inputSchema: z.strictObject({
      id: z.string().describe('The project id from list_projects.'),
      name: z.string().optional(),
      note: z.string().optional(),
      archived: z.boolean().optional(),
    }),
    handler: updateProject,
  },
  {
    name: 'delete_project',
    description:
      'Delete a project. Its charts stay in the library, unfiled; no chart is deleted or changed.',
    inputSchema: z.strictObject({
      id: z.string().describe('The project id from list_projects.'),
    }),
    handler: deleteProject,
  },
  {
    name: 'move_charts',
    description:
      'File live charts in a project, or take them out of every project with projectId null, without changing the charts. Returns the charts moved and, for each chart that was not, why.',
    inputSchema: z.strictObject({
      ids: z.array(z.string()).min(1).max(200).describe('Chart ids from list_charts.'),
      projectId: z
        .string()
        .nullable()
        .describe('An unarchived project id from list_projects, or null to unfile.'),
    }),
    handler: moveCharts,
  },
];
