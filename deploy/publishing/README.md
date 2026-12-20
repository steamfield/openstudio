# Publishing on Cloudflare

These files describe the zone rules that serve published charts from an R2 bucket on a custom
domain (RFC 28, "Serving on Cloudflare"). They are written for `cdn.steamfield.io`; another
installation replaces that hostname in all three rule files, the policy included. Nothing here
changes a live account.

| File | Phase | What it does |
| --- | --- | --- |
| `rules/cache.json` | `http_request_cache_settings` | Caches every object on the hostname, HTML included, for as long as the bucket's `Cache-Control` says |
| `rules/rewrite.json` | `http_request_transform` | Strips query parameters before caching and serves `index.html` for `/c/<id>/` and `/c/<id>/v/<n>/`, since R2 has no index document |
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

Use a dedicated R2 Standard bucket. Disable public access through r2.dev. Set
`OPENSTUDIO_R2_ENDPOINT` to the account S3 origin, `OPENSTUDIO_R2_BUCKET` to the bucket name,
`OPENSTUDIO_R2_ACCESS_KEY_ID` and `OPENSTUDIO_R2_SECRET_ACCESS_KEY` to a bucket-scoped
read/write key, and `OPENSTUDIO_PUBLISH_URL` to the HTTPS custom domain. Set
`OPENSTUDIO_CF_ZONE_ID` and `OPENSTUDIO_CF_PURGE_TOKEN` together to purge on takedown.
Use this configuration before publishing. A change of storage needs a separate migration.

The [URL rewrite rules](https://developers.cloudflare.com/rules/transform/url-rewrite/reference/parameters/)
drop the query string before cache lookup. The browser still sees display parameters.
The server batches 30 URLs per call, below the [single-file purge limit](https://developers.cloudflare.com/cache/how-to/purge-cache/).
A failed purge stays in the journal for the next publication or restart.

The default 8 GB and 800,000 reserved writes leave headroom under the
[R2 Standard monthly allowances](https://developers.cloudflare.com/r2/pricing/). Other buckets
and manual writes also count. Reads above 10 million Class B operations cost $0.36 per million.
Public misses are outside the server's controls. Monitor the account and consider a zone rate
limit on the reader host. For no metered bucket traffic, leave all bucket variables empty and
serve from disk.
