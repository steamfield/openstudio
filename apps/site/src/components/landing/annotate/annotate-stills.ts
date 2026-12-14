/** Build-time stills shared by Annotate.astro and its browser tests. */
import { demoStills, legendForEndLabels } from '../../../demo';
import { ANNOTATE_PHONE_HEIGHT, ANNOTATE_STILL_SIZES } from '../../../landing/annotate';
import { specFor, staticSvg } from '../../../lib/studio-demo';
import { annotateEnd } from './annotate-states';
import { compactSpec } from './compact-spec';

/** Draws the script's end at the page's desktop and compact phone sizes. */
export function annotateStills() {
  const { project } = annotateEnd().history;
  const phoneProject = {
    ...project,
    spec: legendForEndLabels(compactSpec(specFor(project), ANNOTATE_PHONE_HEIGHT, null, null)),
  };
  return demoStills(ANNOTATE_STILL_SIZES.drawn).map(({ id, width, height }) => ({
    id,
    svg: staticSvg(id === 'narrow' ? phoneProject : project, {
      darkMode: 'page',
      width,
      height: id === 'narrow' ? ANNOTATE_PHONE_HEIGHT : height,
      idPrefix: `annotate-${id}`,
    }),
  }));
}
