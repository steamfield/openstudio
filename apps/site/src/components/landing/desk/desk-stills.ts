/** Build-time figures with the same whole-figure sizing as the live desk. */
import { DESK_STILLS } from '../../../landing/desk';
import { staticSvg } from '../../../lib/studio-demo';
import { endDesk, startDesk } from './desk-state';

/** Both states at each paper width; the server shows the end state until the player resets. */
export function deskStills() {
  return [
    { state: 'end', project: endDesk().project },
    { state: 'start', project: startDesk().project },
  ].flatMap(({ state, project }) =>
    DESK_STILLS.map(({ id, width, height }) => ({
      state,
      id,
      svg: staticSvg(project, {
        chromeLayout: 'subtract',
        width,
        height,
        darkMode: 'off',
        idPrefix: `desk-${state}-${id}`,
      }),
    })),
  );
}
