/** Joins the chart's saved frames to the personal catalog and the current editing session. */

import { MAX_SOCIAL_FILES } from '@openstudio/core/social-files';
import type { SocialLayout } from '@openstudio/core/social-layout';
import type { SocialTarget } from '@openstudio/core/social-sizes';
import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { DialogPresence } from '../ui';
import { useEditor } from './EditorProvider';
import { SocialSizeDialog } from './SocialSizeDialog';
import { type SocialSelection, socialCatalog, survivingSelection } from './state/social';
import { useSocialPresets } from './state/social-presets';
import { useSocialExport } from './useSocialExport';

type Mode = 'new' | 'edit' | 'copy';

/** Number of deliberate choices, independent of their equality with defaults. */
export function adjustmentCount(layout?: SocialLayout) {
  return (layout?.noteOffsets?.length ?? 0) + Number(layout?.legendPosition !== undefined);
}

function useSession() {
  const { state, dispatch, route, isTable, hasData, stalePreparation, previewSpec, spec, isChart } =
    useEditor();
  const { presets, warning } = useSocialPresets();
  const { social } = state;
  const layouts = state.history.present.socialLayouts;
  const targets = useMemo(() => socialCatalog(presets, layouts), [presets, layouts]);
  const { active, checkedIds } = survivingSelection(social, targets);
  const checked = checkedIds ?? [];
  const layout = layouts?.find((l) => l.target.id === active.id);
  const personal = presets.find((t) => t.id === active.id);
  const conflict =
    personal && (personal.width !== active.width || personal.height !== active.height);
  const [liveWarning, setLiveWarning] = useState<string>();
  const [legendVisible, setLegendVisible] = useState<boolean>();
  const [dialog, setDialog] = useState<{ mode: Mode; target: SocialTarget }>();
  const change = (change: Partial<SocialSelection>) => dispatch({ type: 'socialChanged', change });
  const unavailable = !hasData
    ? 'Add data on the Data step to preview social sizes.'
    : isTable
      ? 'Social sizes need a fixed height. Tables grow with their rows. Choose a width or switch to a chart.'
      : undefined;
  const canMove =
    isChart &&
    previewSpec === spec &&
    !stalePreparation &&
    state.access === 'owner' &&
    !state.patch;
  useLayoutEffect(() => {
    const { active, checkedIds } = survivingSelection(social, targets);
    if (active.id !== social.activeId || checkedIds?.length !== social.checkedIds?.length) {
      dispatch({ type: 'socialChanged', change: { activeId: active.id, checkedIds } });
      dispatch({
        type: 'noticeShown',
        tone: 'info',
        message: 'A size was removed. Check the selected files.',
      });
    }
  }, [targets, social, dispatch]);
  function saved(target: SocialTarget) {
    setDialog(undefined);
    const add =
      route.name === 'publish' &&
      dialog?.mode !== 'copy' &&
      !targets.some((t) => t.id === target.id) &&
      checked.length < MAX_SOCIAL_FILES;
    change({ activeId: target.id, ...(add && { checkedIds: [...checked, target.id] }) });
  }
  function toggle(id: string) {
    if (checked.includes(id)) change({ checkedIds: checked.filter((item) => item !== id) });
    else if (checked.length < MAX_SOCIAL_FILES) change({ checkedIds: [...checked, id] });
  }
  const files = useSocialExport(active, targets);
  return {
    social,
    targets,
    displayName: (target: SocialTarget) => {
      const matches = targets.filter((t) => t.name.toLowerCase() === target.name.toLowerCase());
      return matches.length === 1 ? target.name : `${target.name} (${matches.indexOf(target) + 1})`;
    },
    active,
    checked,
    toggle,
    unavailable,
    canMove,
    liveWarning,
    setLiveWarning,
    legendVisible,
    setLegendVisible,
    change,
    layout,
    personal,
    conflict,
    warning: conflict ? 'This size uses the dimensions saved with the chart.' : warning,
    dialog,
    saved,
    close: () => setDialog(undefined),
    open: (mode: Mode) =>
      setDialog({ mode, target: mode === 'edit' && personal ? personal : active }),
    ...files,
  };
}

const Context = createContext<ReturnType<typeof useSession> | null>(null);

/** Single session shared by both routes. */
export function SocialProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const { dialog, close, saved } = session;
  return (
    <Context.Provider value={session}>
      {children}
      <DialogPresence>
        {dialog && <SocialSizeDialog {...dialog} onClose={close} onSave={saved} onDelete={close} />}
      </DialogPresence>
    </Context.Provider>
  );
}

/** Access the shared session inside the editor shell.
 * @throws Error for a control mounted outside its provider.
 */
export function useSocial() {
  const value = useContext(Context);
  if (!value) throw new Error('Social sizes require a SocialProvider.');
  return value;
}
