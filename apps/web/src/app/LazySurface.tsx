/** Loads an optional editor surface and keeps import failures local. */

import { type ComponentType, lazy, type ReactNode, Suspense, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { Button, Notice } from '../ui';

type SurfaceLoader<P> = () => Promise<{ default: ComponentType<P> }>;

interface LazySurfaceProps<P> {
  load: SurfaceLoader<P>;
  props: P;
  fallback?: ReactNode;
}

class ImportFailure extends Error {
  constructor(cause: unknown) {
    super('The editor surface import failed.', { cause });
  }
}

function lazySurface<P>(load: SurfaceLoader<P>) {
  return lazy(async () => {
    try {
      return await load();
    } catch (cause) {
      throw new ImportFailure(cause);
    }
  });
}

function ImportFallback({ error, retry }: { error: unknown; retry: () => void }) {
  if (!(error instanceof ImportFailure)) throw error;
  return (
    <Notice
      title="This part of the editor did not load. Check your connection and try again."
      actions={<Button onPress={retry}>Try again</Button>}
    />
  );
}

/**
 * Loads a surface through React.lazy, Suspense and a local import-error boundary.
 * Pass a module-level import loader so ordinary renders keep the same component.
 * Retry creates a fresh lazy component because React caches rejected imports.
 * @throws {unknown} When the loaded surface throws while rendering, for the outer boundary.
 */
export function LazySurface<P extends object>({ load, props, fallback }: LazySurfaceProps<P>) {
  const [surface, setSurface] = useState(() => ({
    load,
    Component: lazySurface(load),
    version: 0,
  }));
  if (surface.load !== load)
    setSurface({ load, Component: lazySurface(load), version: surface.version + 1 });
  const Surface = surface.Component;
  return (
    <Suspense fallback={fallback ?? <output className="type-body text-muted">Loading</output>}>
      <ErrorBoundary
        resetKeys={[load]}
        onReset={() =>
          setSurface({ load, Component: lazySurface(load), version: surface.version + 1 })
        }
        fallbackRender={({ error, resetErrorBoundary }) => (
          <ImportFallback error={error} retry={resetErrorBoundary} />
        )}
      >
        <Surface key={surface.version} {...props} />
      </ErrorBoundary>
    </Suspense>
  );
}
