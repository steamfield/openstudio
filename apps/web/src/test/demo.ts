/** The assembled demo page with a real accounts server behind the network boundary. */
import { onTestFinished } from 'vitest';
import { accountsServer } from './local-server';
import { network } from './network/browser';
import { forwardToServer, localRoute } from './network/studio-server';

/** Insert the same opt-in marker as the static assembly. */
export function demoPage() {
  const marker = document.createElement('meta');
  marker.name = 'openstudio-demo';
  marker.content = '/app/';
  document.head.append(marker);
  onTestFinished(() => marker.remove());
}

/** A direct tag lets feature tests use an established session without testing discovery. */
export async function demoMember(direct = false) {
  const server = await accountsServer({ env: { OPENSTUDIO_EDITOR_PATH: '/app/' } });
  demoPage();
  localStorage.setItem('openstudio:member', '1');
  if (!direct) document.querySelector('meta[name="openstudio-server"]')?.remove();
  network.use(
    localRoute(
      'GET',
      (path) => path === '/_studio/v1/me',
      ({ request }) => {
        if (request.headers.has('X-OpenStudio-Token')) return;
        const headers = new Headers(request.headers);
        headers.set('X-OpenStudio-Token', server.key);
        return forwardToServer(request, headers);
      },
    ),
  );
  return server;
}
