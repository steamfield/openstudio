/** The live social frame and final image share the same logical chart and target geometry. */
import type { ChartLayout } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from '@openstudio/core/errors';
import { socialFrame } from '@openstudio/core/social-frame';
import { noteConflict, resolveSocialSpec } from '@openstudio/core/social-layout';
import { chartOf } from '@openstudio/core/spec-kind';
import { type MountedVisualization, mountVisualization } from '@openstudio/mount';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Loading, useLoadingTransition } from '../ui';
import { SocialNote } from './canvas/SocialNote';
import { ZoomControl } from './canvas/ZoomControl';
import { checkCredits, socialNoteWarning } from './commands/social-render-checks';
import { useEditor } from './EditorProvider';
import { useSocial } from './SocialProvider';
import { selectImageSource } from './state/selectors';

function useFrame() {
  const { state, previewSpec } = useEditor();
  const source = selectImageSource(state, previewSpec);
  const { active, layout, social } = useSocial();
  const selected = social.scope === 'size' ? layout : undefined;
  return useMemo(() => {
    try {
      return {
        frame: socialFrame(selected ? resolveSocialSpec(source, selected) : source, active),
      };
    } catch (error) {
      if (error instanceof ProjectFormatError) return { error: error.message };
      console.error('Social frame failed.', error);
      return { error: 'Could not draw this size.' };
    }
  }, [active, selected, source]);
}

function LiveChart({ scale }: { scale: number }) {
  const { proof, canMove, active, social, setLegendVisible, setLiveWarning } = useSocial();
  const { frame, error } = useFrame();
  const host = useRef<HTMLDivElement>(null);
  const live = useRef<MountedVisualization | null>(null);
  const [layout, setLayout] = useState<ChartLayout | null>(null);
  const [background, setBackground] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const render = proof.render;
  const loading = useLoadingTransition(!error && (!frame || !render));
  useLayoutEffect(() => {
    setLiveWarning(undefined);
    if (loading.visible || !host.current || !frame || !render) return;
    setFailure(null);
    const mount = mountVisualization(host.current, frame.spec, {
      interaction: 'read',
      reader: false,
      darkMode: render.darkMode,
      onDrawn: ({ layout }) => setLayout(layout),
      onError: setFailure,
    });
    live.current = mount;
    setLayout(mount.layout);
    const drawn = mount.chrome();
    setBackground(drawn?.background);
    if (drawn) {
      try {
        checkCredits(active, frame.spec, drawn.chrome);
        setLiveWarning(socialNoteWarning(active, mount.layout));
      } catch (error) {
        if (error instanceof ProjectFormatError) setLiveWarning(error.message);
        else {
          console.error('Could not verify this size.', error);
          setLiveWarning('Check your credits in Preview export.');
        }
      }
    }
    setLegendVisible(
      mount.layout?.legends.some(({ bounds }) => bounds.width > 0 && bounds.height > 0),
    );
    return () => {
      live.current = null;
      mount.destroy();
    };
  }, [frame, render, setLegendVisible, active, setLiveWarning, loading.visible]);
  if (loading.visible || !frame || !render)
    return error ? (
      <p className="type-body p-3 text-ink">{error}</p>
    ) : (
      <Loading transition={loading.props} className="p-3" label="Loading fonts" />
    );
  const chart = chartOf(frame.spec);
  const mounted = live.current;
  const editable = canMove && chart && !layout?.facet && !noteConflict(chart, active);
  const { left, top, width, height, density } = frame;
  return (
    <>
      <div
        className="absolute inset-0"
        style={{ backgroundColor: layout?.theme.colors.background ?? background }}
      />
      <div
        className="absolute origin-top-left"
        style={{ left, top, width, height, transform: `scale(${density})` }}
      >
        <div className="studio-chart font-chart size-full pointer-events-none" ref={host} inert />
        {failure && (
          <p role="alert" className="type-body absolute inset-0 bg-canvas p-3 text-danger">
            {failure}
          </p>
        )}
        {editable &&
          mounted &&
          layout?.annotations.map((a) =>
            a.type === 'text' &&
            a.bounds &&
            a.label?.visible &&
            a.id &&
            a.footnoteIndex === undefined ? (
              <SocialNote
                key={`${social.scope}:${a.id}`}
                mount={mounted}
                chart={chart}
                id={a.id}
                box={a.bounds}
                scale={scale * density}
              />
            ) : null,
          )}
      </div>
    </>
  );
}

/** A fresh target fits both axes. Zoom changes display size only. */
export function SocialCanvas() {
  const { active, proof, show } = useSocial();
  const { stalePreparation } = useEditor();
  const desk = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [fit, setFit] = useState(1);
  const { width, height } = active;
  useLayoutEffect(() => {
    const surface = desk.current;
    if (!surface) return;
    function measure(node: HTMLDivElement) {
      setFit(
        Math.max(
          0.01,
          Math.min(1, (node.clientWidth - 48) / width, (node.clientHeight - 84) / height),
        ),
      );
    }
    measure(surface);
    const observer = new ResizeObserver(() => measure(surface));
    observer.observe(surface);
    return () => observer.disconnect();
  }, [width, height]);
  const scale = zoom === null ? fit : zoom / 100;
  const error = stalePreparation ?? (show ? proof.error : undefined);
  return (
    <div className="relative min-h-0 min-w-0 bg-panel">
      <div ref={desk} className="absolute inset-0 overflow-auto px-6 pt-6 pb-14">
        {error ? (
          <div className="mx-auto grid max-w-96 gap-3 bg-canvas p-4 text-ink">
            <p role="alert" className="type-body wrap-anywhere">
              {error.includes(active.name) ? error : `${active.name} · ${error}`}
            </p>
            {!stalePreparation && <Button onPress={proof.retry}>Try preview again</Button>}
          </div>
        ) : (
          <div
            className="relative mx-auto overflow-hidden ring-1 ring-line"
            style={{ width: width * scale, height: height * scale }}
          >
            <div
              className="absolute origin-top-left overflow-hidden bg-canvas"
              style={{ width, height, transform: `scale(${scale})` }}
            >
              {show ? (
                proof.url && (
                  <img
                    src={proof.url}
                    width={width}
                    height={height}
                    alt={`${active.name} export preview`}
                  />
                )
              ) : (
                <LiveChart scale={scale} />
              )}
            </div>
          </div>
        )}
      </div>
      {show && proof.pending && (
        <output className="type-caption absolute bottom-4 left-4 bg-canvas p-2 text-ink">
          Updating preview…
        </output>
      )}
      <ZoomControl level={Math.round(scale * 100)} onLevel={setZoom} onFit={() => setZoom(null)} />
    </div>
  );
}
