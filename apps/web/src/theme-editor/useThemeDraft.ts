import type { StudioTheme } from '@openstudio/core/theme/types';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { installLeaveGuard } from '../app/leave-guard';

/** Keeps the saved baseline separate from the draft and guards every route out of it. */
export function useThemeDraft(pendingWork = false) {
  const [saved, setSaved] = useState<StudioTheme | null>(null);
  const [draft, updateDraft] = useState<StudioTheme | null>(null);
  const [pendingFonts, setPendingFonts] = useState<ReadonlyMap<string, Uint8Array>>(new Map());
  const setDraft = (theme: StudioTheme | null) => {
    const referenced = new Set(theme?.fonts.map((font) => font.assetId));
    setPendingFonts((previous) => new Map([...previous].filter(([id]) => referenced.has(id))));
    updateDraft(theme);
  };
  const [pending, setPending] = useState<(() => void) | null>(null);
  const uploadEpoch = useRef(0);
  const dirty = pendingWork || JSON.stringify(saved) !== JSON.stringify(draft);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const accept = (theme: StudioTheme | null) => {
    uploadEpoch.current++;
    setSaved(theme);
    setPendingFonts(new Map());
    updateDraft(theme);
  };
  useLayoutEffect(
    () =>
      installLeaveGuard((proceed) => {
        if (dirtyRef.current) setPending(() => proceed);
        else proceed();
      }),
    [],
  );
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, []);
  return {
    saved,
    draft,
    setDraft,
    pendingFonts,
    addPendingFont: (id: string, bytes: Uint8Array) => {
      setPendingFonts((previous) => new Map(previous).set(id, bytes));
    },
    dirty,
    dirtyRef,
    accept,
    uploadEpoch,
    discard: () => {
      uploadEpoch.current++;
      setPendingFonts(new Map());
      updateDraft(saved);
    },
    pending,
    cancelLeave: () => setPending(null),
    confirmLeave: () => {
      uploadEpoch.current++;
      dirtyRef.current = false;
      setPendingFonts(new Map());
      updateDraft(saved);
      setPending(null);
      pending?.();
    },
  };
}
