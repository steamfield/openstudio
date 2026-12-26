/**
 * Lets a test change what the real server answers to a read, so it can show the editor a server
 * state the test server doesn't produce yet (passwords turned off, an older server's answer).
 */
import { forwardToServer, localRoute, STUDIO_V1 } from '../../test/network/studio-server';

/**
 * A handler that sends `GET {path}` to the real server and answers with the JSON body `change`
 * returns for it. Add it with `network.use(...)`.
 */
export function answerWith(path: string, change: (body: Record<string, unknown>) => unknown) {
  return localRoute(
    'GET',
    (requested) => requested === `${STUDIO_V1}${path}`,
    async ({ request }) => {
      const body = (await (await forwardToServer(request)).json()) as Record<string, unknown>;
      return Response.json(change(body));
    },
  );
}
