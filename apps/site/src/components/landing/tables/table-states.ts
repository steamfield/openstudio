/**
 * The tables section's two projects: the table as the script starts it,
 * ordered by source, and as it ends, ordered by 2024. The island draws
 * these; the build-time still draws the end one.
 */
import { END_SORT, energyTable, START_SORT } from '../../../landing/tables';
import { type StudioProject, sampleProject } from '../../../lib/studio-demo';

/** The table as the script starts: every row, by source. */
export const START_PROJECT: StudioProject = sampleProject(energyTable(START_SORT));

/** The table's spec as the script ends: ordered by 2024 (the search is reader state, not spec). */
export const END_PROJECT: StudioProject = sampleProject(energyTable(END_SORT));
