/** The stdio tool inventory adds a local file wherever the HTTP tool takes tabular data. */
import { z } from '@hono/zod-openapi';
import type { Tool } from '@modelcontextprotocol/server';
import { DATA_SOURCE_MESSAGE, REPLACEMENT_SOURCE_MESSAGE } from '../mcp/columnar';
import { MCP_TOOLS } from '../mcp/tools';

/** Only these tools may ask the command to read a file. */
export function acceptsFile(name: string): boolean {
  return name === 'create_chart' || name === 'replace_data';
}

/** Lists the HTTP schemas with the additional source described on each applicable field. */
export function listedTools(): Tool[] {
  return MCP_TOOLS.map(({ name, description, inputSchema }) => {
    const schema = z.toJSONSchema(inputSchema);
    const { properties } = schema;
    if (acceptsFile(name) && properties) {
      const message = name === 'create_chart' ? DATA_SOURCE_MESSAGE : REPLACEMENT_SOURCE_MESSAGE;
      const choice = message.replace(' or ', ', ').replace(/\.$/, ' or dataFile.');
      for (const field of Object.values(properties)) {
        if (typeof field === 'object' && field.description)
          field.description = field.description.replace(message, choice);
      }
      properties.dataFile = {
        type: 'string',
        description: `Absolute path to a CSV, TSV, OpenData result or JSON array of objects on this machine. ${choice}`,
      };
    }
    return { name, description, inputSchema: schema as Tool['inputSchema'] };
  });
}
