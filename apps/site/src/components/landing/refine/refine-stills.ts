/** Build-time stills shared by Refine.astro and its browser tests. */
import { demoStills, legendForEndLabels } from '../../../demo';
import { REFINE_CHART_SIZES, REFINE_PHONE_HEIGHT } from '../../../landing/refine';
import { specFor, staticSvg } from '../../../lib/studio-demo';
import { compactSpec } from './compact-spec';
import { refineEnd } from './refine-states';

/** Draws the script's end at the page's desktop and compact phone sizes. */
export function refineStills() {
  const { project } = refineEnd().history;
  const phoneProject = {
    ...project,
    spec: legendForEndLabels(compactSpec(specFor(project), REFINE_PHONE_HEIGHT)),
  };
  return demoStills(REFINE_CHART_SIZES.drawn).map(({ id, width, height }) => ({
    id,
    svg: staticSvg(id === 'narrow' ? phoneProject : project, {
      darkMode: 'page',
      width,
      height: id === 'narrow' ? REFINE_PHONE_HEIGHT : height,
      idPrefix: `refine-${id}`,
    }),
  }));
}
