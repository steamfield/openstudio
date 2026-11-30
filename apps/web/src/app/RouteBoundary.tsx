/** Catches a render failure in one route and shows a full-page fallback. */

import { Component, type ReactNode } from 'react';
import { Button } from '../ui';
import { parseAppRoute } from './routes';

interface RouteBoundaryProps {
  /** The route's screen. */
  children: ReactNode;
}

/** The full-page fallback: reassurance, a way back to the library, and a reload. */
export function RouteFallback() {
  // On the library itself the link would go nowhere, so only Reload is offered.
  const onLibrary = parseAppRoute(location.hash).name === 'library';
  return (
    <main className="type-body min-h-screen bg-canvas px-4 py-8 text-ink sm:px-8">
      <div className="mx-auto flex max-w-160 flex-col items-start gap-4">
        <h1 className="type-headline">Something went wrong on this page</h1>
        <p className="type-body-large text-ink-2">
          Your saved charts are safe. Go back to the library or reload.
        </p>
        <div className="flex flex-wrap gap-2">
          {!onLibrary && (
            <Button variant="primary" href="#/">
              Open library
            </Button>
          )}
          <Button variant={onLibrary ? 'primary' : 'secondary'} onPress={() => location.reload()}>
            Reload
          </Button>
        </div>
      </div>
    </main>
  );
}

/**
 * Replaces a route that threw while rendering with {@link RouteFallback}. React
 * logs the caught error once, so this does not. Key it on the route name so
 * moving to another route resets it.
 */
export class RouteBoundary extends Component<RouteBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? <RouteFallback /> : this.props.children;
  }
}
