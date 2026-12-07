/** Mount-free sample data; the landing annotate sample's annual report figures. */
import { readPastedTable, titleOf } from '../../../lib/studio-data';
import type { OperationCall, StudioProject } from '../../../lib/studio-demo';
import { demoContext, runOperation } from '../../../lib/studio-demo-operations';

const TABLE =
  'year\trevenue\tcompany\n2019-01-01\t280\tAmazon\n2020-01-01\t386\tAmazon\n2021-01-01\t470\tAmazon\n2022-01-01\t514\tAmazon\n2023-01-01\t574\tAmazon\n2024-01-01\t638\tAmazon\n2019-01-01\t268\tApple\n2020-01-01\t296\tApple\n2021-01-01\t378\tApple\n2022-01-01\t387\tApple\n2023-01-01\t387\tApple\n2024-01-01\t396\tApple\n2019-01-01\t161\tAlphabet\n2020-01-01\t182\tAlphabet\n2021-01-01\t257\tAlphabet\n2022-01-01\t283\tAlphabet\n2023-01-01\t307\tAlphabet\n2024-01-01\t350\tAlphabet\n2019-01-01\t135\tMicrosoft\n2020-01-01\t153\tMicrosoft\n2021-01-01\t185\tMicrosoft\n2022-01-01\t204\tMicrosoft\n2023-01-01\t228\tMicrosoft\n2024-01-01\t262\tMicrosoft\n2019-01-01\t71\tMeta\n2020-01-01\t86\tMeta\n2021-01-01\t118\tMeta\n2022-01-01\t117\tMeta\n2023-01-01\t135\tMeta\n2024-01-01\t164\tMeta';
export function start(): StudioProject {
  const table = readPastedTable(TABLE);
  if (!table.ok) throw new Error(`W10 sample could not be read: ${table.message}`);
  const chart = runOperation(
    table.project,
    { name: 'chartType.choose', input: { type: 'line' } },
    demoContext('notes-start'),
  );
  if (!chart.ok) throw new Error(`W10 sample could not be charted: ${chart.message}`);
  return { ...chart.project, spec: { ...chart.project.spec, annotations: [] } };
}
export function fieldValue(project: StudioProject, key: string): string | undefined {
  if (key === 'note') {
    const note =
      'annotations' in project.spec
        ? project.spec.annotations?.find((n) => n.type === 'text')
        : null;
    return note?.type === 'text' ? note.text : undefined;
  }
  if (!['title', 'subtitle', 'source'].includes(key)) return undefined;
  const value = project.spec.chrome?.[key as 'title' | 'subtitle' | 'source'];
  return typeof value === 'string' ? value : (value?.text ?? '');
}
export function fieldCall(project: StudioProject, key: string, text: string): OperationCall | null {
  if (key === 'note') {
    const note =
      'annotations' in project.spec
        ? project.spec.annotations?.find((n) => n.type === 'text')
        : null;
    return note?.id
      ? { name: 'annotation.update', input: { ref: `annotation:${note.id}`, changes: { text } } }
      : null;
  }
  return ['title', 'subtitle', 'source'].includes(key)
    ? { name: 'text.set', input: { key, text } }
    : null;
}
export function stillAlt(project: StudioProject): string {
  return `Line chart titled “${titleOf(project)}”, note: ${fieldValue(project, 'note') ?? 'none'}`;
}
