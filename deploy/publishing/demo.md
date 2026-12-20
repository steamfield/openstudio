# Optional static demo

A self-hosted newsroom can serve the built editor, accounts and public charts directly
from [Compose](../compose.yaml). It needs none of the settings on this page. Use this
layout only to keep a public, browser-only editor on the same origin as an invitation-only
workspace. Enabling it exposes an access request form. It does not enable open registration.

## One public origin

1. Run the accounts container on loopback. Set `OPENSTUDIO_PUBLIC_URL` to the public HTTPS
   origin, for example `https://studio.steamfield.io`, and `OPENSTUDIO_EDITOR_PATH=/app/`.
   Set `OPENSTUDIO_ORIGIN_SECRET` to 32 random bytes encoded in hex. Generate a separate
   `OPENSTUDIO_SECRET` for accounts. Keep both out of source control and build logs.
2. Choose [disk or object storage](README.md) before publishing. On disk, preserve the
   public `/p/` route and the sandbox response headers. Published files then depend on the
   server. A separate bucket hostname can keep serving readers while the editor is offline.
3. Build the static site and editor from the same revision as the server with
   `OPENSTUDIO_DEMO=1 bun run build:deploy`. Keep `OPENSTUDIO_DEMO` unset for ordinary
   builds. The editor checks a session hint only in a demo build. A signed-out visitor
   should be able to open the editor with the origin offline.
4. Serve the site at the root and the static editor at `/app/`. A reverse proxy can use
   the paths in [wrangler.jsonc](../../wrangler.jsonc) as its forwarding list. Pass the
   public Host and Origin, preserve cookies, redirects and response streams, and disable
   proxy caching for all account pages and API responses. Replace any incoming
   `X-OpenStudio-Origin` and `X-OpenStudio-Client-IP` with the shared origin secret and
   the trusted visitor address. Never log request links, callback query strings, cookies
   or tokens. Restrict direct access to the origin even with the secret enabled.
5. Visit `/setup` with the code from the private data directory. Verify sign-in and
   sign-out before sharing the request form. Approval authorizes one member invitation.
   People must keep their private request link. The server sends no request email.

## Cloudflare option

A named Tunnel can connect a dedicated origin hostname such as `origin.steamfield.io`
to the loopback service. In its ingress configuration set
`originRequest.httpHostHeader` to the public editor host, for example `studio.steamfield.io`.
Keep a final catch-all 404 rule. Do not route the origin hostname back to the Worker.

Use the repository Worker on the public editor hostname. Set its `OPENSTUDIO_ORIGIN`
binding to the tunnel origin, including HTTPS, and store the matching
`OPENSTUDIO_ORIGIN_SECRET` as a Worker secret. Supply the origin in the deploy configuration.
The Worker does not need a bucket binding or storage credentials.
[Workers static assets](https://developers.cloudflare.com/workers/static-assets/binding/)
serve matching site and editor files directly. The [Workers Free allowance](https://developers.cloudflare.com/workers/platform/pricing/)
covers 100,000 dynamic requests a day. Account requests, API traffic and proxying public
disk files use that allowance. Watch daily usage. A separate object hostname avoids those
Worker requests but introduces [metered storage and reads](README.md#free-plan-limits).

## Check and maintain the installation

- Confirm a direct request to the private origin without the secret returns 403. Health
  remains available for Docker. The backup command uses a separate private credential
  that only authorizes a live snapshot. Confirm static visitor traffic does not fetch the profile.
- Request access, approve it under Members, claim the account and open a saved chart.
  Test a correction in an article on another origin. Unpublish and reload the article
  after the cache lifetime. For object storage, stop only the test container and confirm
  a published chart still draws directly from its public hostname.
- Schedule a daily `docker compose exec -T openstudio bun /app/main.js backup /data`
  on the host with a separate backup volume. Restore a test copy into a new folder.
  Keep the account secret separately and include any external bucket in disaster recovery.
- Update both builds together. On a version mismatch or server outage, retry or explicitly
  continue signed out. Browser charts stay local until their owner chooses to copy them.
  To retire the demo, replace the static build with an ordinary build and remove the
  forwarding rules after preserving access to any existing public charts.
