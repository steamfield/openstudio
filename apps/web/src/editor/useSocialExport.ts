/** One abortable proof and one export job per editor, independent of inspector disclosure. */
import { ProjectFormatError } from '@openstudio/core/errors';
import type { SocialTarget } from '@openstudio/core/social-sizes';
import { darkModeOf, exportDarkMode } from '@openstudio/core/theme/dark-mode';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { downloadSocial, socialPng } from './commands/social-download';
import { useEditor } from './EditorProvider';
import { selectImageSource } from './state/selectors';

/** A retained proof can be shown while updating only if it belongs to this same frame. */
function useProof(active: SocialTarget, show: boolean) {
  const { state, previewSpec, themeFonts, chartId } = useEditor();
  const project = state.history.present;
  const source = selectImageSource(state, previewSpec);
  const mode = exportDarkMode(darkModeOf(project));
  const render = useMemo(
    () => themeFonts && { darkMode: mode, fonts: themeFonts.fonts },
    [mode, themeFonts],
  );
  const [attempt, retry] = useState(0);
  const request = useMemo(
    () => (show && render ? { active, project, source, render, attempt, chartId } : null),
    [show, render, active, project, source, attempt, chartId],
  );
  const [result, setResult] = useState<{
    request: NonNullable<typeof request>;
    url?: string;
    advisory?: string;
    error?: string;
  }>();
  const previous = useRef<SocialTarget | null>(null);
  useEffect(() => {
    if (!request) {
      previous.current = null;
      setResult(undefined);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const start = async () => {
      try {
        let advisory: string | undefined;
        const image = await socialPng(
          request.project,
          request.source,
          request.active,
          request.render,
          signal,
          (message) => {
            advisory = message;
          },
        );
        if (!signal.aborted) setResult({ request, advisory, url: URL.createObjectURL(image) });
      } catch (error) {
        if (signal.aborted) return;
        if (!(error instanceof ProjectFormatError)) console.error('Social preview failed.', error);
        setResult({
          request,
          error:
            error instanceof ProjectFormatError
              ? error.message
              : 'Could not preview this size. Try again.',
        });
      }
    };
    const timer = window.setTimeout(start, previous.current === request.active ? 350 : 0);
    previous.current = request.active;
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [request]);
  const url = result?.url;
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  const same =
    request && result?.request.active === request.active && result.request.chartId === chartId;
  return {
    render,
    url: same ? url : undefined,
    advisory: result?.request === request ? result?.advisory : undefined,
    error: result?.request === request ? result?.error : undefined,
    pending: show && result?.request !== request,
    retry: () => retry((n) => n + 1),
  };
}

/** Abort stale jobs before the old result can reach the download link. */
export function useSocialExport(active: SocialTarget, targets: readonly SocialTarget[]) {
  const { state, route, commandDeps, stalePreparation } = useEditor();
  const { social, access } = state;
  const show =
    social.enabled && route.name !== 'data' && (route.name === 'publish' || social.proof);
  const proof = useProof(active, show && access === 'owner' && !stalePreparation);
  const job = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState('');
  const [failure, setFailure] = useState<string>();
  const snapshot = useMemo(
    () => ({
      targets,
      social,
      project: state.history.present,
      year: state.previewYear,
      access,
      step: route.name,
      render: proof.render,
    }),
    [targets, social, state.history.present, state.previewYear, access, route.name, proof.render],
  );
  useLayoutEffect(() => {
    if (snapshot.step !== 'publish' || !snapshot.social.enabled) job.current?.abort();
    setProgress('');
    setFailure(undefined);
    return () => {
      job.current?.abort();
      job.current = null;
    };
  }, [snapshot]);
  async function download() {
    if (job.current || !snapshot.render || commandDeps.getState().exporting) return;
    const controller = new AbortController();
    job.current = controller;
    setFailure(undefined);
    try {
      const error = await downloadSocial(
        commandDeps,
        snapshot.targets,
        snapshot.render,
        controller,
        setProgress,
      );
      if (job.current === controller) setFailure(error?.message);
    } finally {
      if (job.current === controller) {
        job.current = null;
        setProgress('');
      }
    }
  }
  return { proof, show, progress, failure, download, cancel: () => job.current?.abort() };
}
