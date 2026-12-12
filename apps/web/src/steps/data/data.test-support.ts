import { downloadProject, importData, type Studio } from '../../test/data-step';
import { renderStudio } from '../../test/studio';

export async function sourceValues(studio: Studio, column: string): Promise<unknown[]> {
  const project = await downloadProject(studio);
  return project.source.map((row: Record<string, unknown>) => row[column]);
}

export async function openPlaces(data: string) {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, data);
  return studio;
}

export function header(studio: Studio, column: string) {
  return studio
    .getByRole('region', { name: 'Data editor', exact: true })
    .getByRole('columnheader', { name: new RegExp(`^${column} column, `) });
}
