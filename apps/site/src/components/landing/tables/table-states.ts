/**
 * The tables section's two projects: the table as the script starts it,
 * ordered by source, and as it ends, ordered by 2024 high to low. The island
 * draws these; the build-time stills draw the end one.
 */
import { END_SORT, energyTable, START_SORT } from '../../../landing/tables';
import { type StudioProject, sampleProject } from '../../../lib/studio-demo';

/** The table as the script starts: every row, by source. */
export const START_PROJECT: StudioProject = sampleProject(energyTable(START_SORT));

/** The table as the island loads and the server renders it: every row, by 2024 high to low. */
export const END_PROJECT: StudioProject = sampleProject(energyTable(END_SORT));
