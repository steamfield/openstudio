import { themeSheetSpecs } from '@openstudio/core/samples/theme-sheet';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { type MountedVisualization, mountVisualization } from '@openstudio/mount';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type FontRegistration, registerFonts } from '../themes/fonts';
import type { ThemeAssetFont } from '../themes/theme-library';
import { Loading, Notice, useLoadingTransition } from '../ui';

function SheetChart({ spec, dark }: { spec: SupportedSpec; dark: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const mounted = useRef<MountedVisualization | null>(null);
  const drawn = useRef<SupportedSpec | null>(null);
  const latest = useRef({ spec, dark });
  latest.current = { spec, dark };
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!host.current) return;
    const drawing = mountVisualization(host.current, latest.current.spec, {
      darkMode: latest.current.dark ? 'force' : 'off',
      interaction: 'read',
      reader: false,
      onError: setError,
    });
    mounted.current = drawing;
    drawn.current = latest.current.spec;
    return () => {
      drawing.destroy();
      mounted.current = null;
    };
  }, []);
  useEffect(() => mounted.current?.setDarkMode(dark ? 'force' : 'off'), [dark]);
  useEffect(() => {
    if (drawn.current !== spec) {
      mounted.current?.update(spec);
      drawn.current = spec;
    }
  }, [spec]);
  return (
    <>
      {error && <Notice tone="danger" title={error} />}
      {'type' in spec && spec.type === 'map' ? (
        <div className="h-96 min-w-0">
          <div ref={host} className="studio-chart font-chart h-full min-w-0" />
        </div>
      ) : (
        <div
          ref={host}
          className={
            'type' in spec
              ? 'studio-chart font-chart min-w-0'
              : 'studio-chart font-chart min-h-96 min-w-0'
          }
        />
      )}
    </>
  );
}
export function ThemeSheet({
  theme,
  dark,
  fonts,
}: {
  theme: StudioTheme;
  dark: boolean;
  fonts: ThemeAssetFont[] | null;
}) {
  const [readyFonts, setReadyFonts] = useState<ThemeAssetFont[] | null>(
    fonts?.length ? null : fonts,
  );
  useEffect(() => {
    let active = true;
    let registration: FontRegistration | undefined;
    if (fonts === null) return;
    // Wait until a family edit settles before registering its next face.
    const timer = window.setTimeout(
      () => {
        void registerFonts(fonts).then((result) => {
          if (!active) result.release();
          else {
            registration = result;
            setReadyFonts(fonts);
          }
        });
      },
      fonts.length ? 250 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
      registration?.release();
    };
  }, [fonts]);
  const specs = useMemo(
    () =>
      themeSheetSpecs.map((sample) => ({
        ...sample,
        chrome: {
          ...sample.chrome,
          ...(theme.config.chrome?.source?.prefix &&
            typeof sample.chrome?.source === 'string' && {
              source: sample.chrome.source.replace(/^Source:/i, '').trim(),
            }),
          ...(theme.footer.brand !== undefined && { brand: theme.footer.brand }),
        },
        theme: theme.config,
        watermark: theme.footer.attribution,
      })),
    [theme.config, theme.footer.attribution, theme.footer.brand],
  );
  const fontsReady = fonts !== null && readyFonts === fonts;
  const loading = useLoadingTransition(!fontsReady);
  return (
    <section className="grid gap-4" aria-label="Theme sheet">
      {loading.visible && <Loading transition={loading.props} label="Loading fonts" />}
      <div className="grid grid-cols-2 gap-px border border-line bg-line">
        {specs.map((spec, index) => (
          <section
            key={index}
            aria-label={`${['Line', 'Bar', 'Map', 'Table'][index]} preview`}
            className="min-w-0 bg-canvas p-4"
          >
            {!loading.visible && <SheetChart spec={spec} dark={dark} />}
          </section>
        ))}
      </div>
    </section>
  );
}
