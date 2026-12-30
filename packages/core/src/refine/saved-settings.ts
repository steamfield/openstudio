/** Project settings for controls whose inactive form cannot hold the authored values. */
import type { StudioProject } from '../project';
import type { RefineSettings } from '../project-format/types';

/** Save one inactive control, removing the envelope field when the last control returns. */
export function withSavedSetting<K extends keyof RefineSettings>(
  project: StudioProject,
  key: K,
  value: RefineSettings[K],
): StudioProject {
  const settings = { ...project.refineSettings };
  if (value === undefined) delete settings[key];
  else settings[key] = value;
  if (Object.keys(settings).length) return { ...project, refineSettings: settings };
  const { refineSettings: _settings, ...rest } = project;
  return rest;
}
