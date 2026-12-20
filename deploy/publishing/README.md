# Publishing on Cloudflare

These files describe the zone rules that serve published charts from an R2 bucket on a custom
domain (RFC 28, "Serving on Cloudflare"). They are written for `cdn.steamfield.io`; another
installation replaces that hostname in all three rule files, the policy included. Nothing here
changes a live account.

| File | Phase | What it does |
| --- | --- | --- |
| `rules/cache.json` | `http_request_cache_settings` | Caches every object on the hostname, HTML included, for as long as the bucket's `Cache-Control` says, and leaves the query string out of the cache key |
| `rules/rewrite.json` | `http_request_transform` | Serves `index.html` for `/c/<id>/` and `/c/<id>/v/<n>/`, since R2 has no index document |
| `rules/response-headers.json` | `http_response_headers_transform` | Sets the content security policy, `nosniff`, `Referrer-Policy`, `Cross-Origin-Resource-Policy: cross-origin` and `X-Robots-Tag: noindex` on every response, and `Access-Control-Allow-Origin: *` on `runtime/` and `fonts/` |

Cache lifetimes come from the objects, not from the rules: the server writes each object's
`Cache-Control` when it uploads it (`apps/api/src/publish/r2.ts`).

## Adding the rules

Each file lists rules in the Rulesets API's shape. Add them one at a time, either in the dashboard
(Rules, then the matching rule type) or by posting each rule object to the phase entrypoint's rule
list:

```sh
curl -X POST "https://api.cloudflare.com/client/v4/zones/$ZONE_ID/rulesets/$RULESET_ID/rules" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" --data @one-rule.json
```

`$RULESET_ID` is the phase entrypoint's id from
`GET /zones/$ZONE_ID/rulesets/phases/<phase>/entrypoint`. Don't `PUT` the entrypoint: that
replaces every rule in the phase, including ones that serve other hostnames in the zone. Every
expression is scoped to the publication hostname for the same reason.

The purge token needs only Zone, Cache Purge, on this one zone. The server purges by URL
(`apps/api/src/publish/purge.ts`), never everything.

## Checking a live hostname

After any change, publish a chart and run:

```sh
bun deploy/publishing/verify.ts https://cdn.steamfield.io/ <public id> <version>
```

It sends GET requests only. It checks the stable and version directory rewrites, the stable page,
a version file, the policy and security headers on each, each cache lifetime, `Origin: null`
CORS on the runtime module and a shared font the page loads, and a 404 for a missing object.
Add `--indexable` for an installation that wants search engines to index its charts. It exits 1
and prints one line per mismatch.

## Free plan limits

Everything above works on the free plan, with these limits:

- Cache Rules can't set a TTL by status code there, so a 404 is cached only as R2's own headers
  allow. Requests for distinct missing paths reach R2 as Class B reads.
- Purge by URL takes at most 30 URLs per call, and the server batches to that size. Purge calls
  are also rate limited per zone, so unpublishing many charts at once can see refusals, which the
  server reports instead of dropping.
- If the dashboard refuses the cache key's query-string setting on the zone's plan, leave it out:
  charts read their URL parameters in the browser, so a query string only splits the cache.
- The free plan's single rate-limiting rule is not part of these files. Add it to the hostname by
  hand if reads of missing paths become a cost.
