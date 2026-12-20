# Hosting published charts

**Start with disk.** An accounts server already has everything it needs. Leave the
publication storage and Cloudflare settings empty. Readers use `/p/c/<id>/` on your server.
The editor, reader, TLS proxy and backups can all run without a Cloudflare account.
The [Docker guide](../../apps/site/src/content/docs/self-hosting/docker.mdx) covers that setup.

Choose the storage destination before your first publication. Saved versions pin absolute
links and the server records which keys it owns. Moving a live installation requires copying
its objects and keeping its existing reader addresses working. Changing environment variables
alone does neither.

## Set a publishing budget

Disk and object storage use the same limits. To change one, set a positive whole number
in the Compose environment file and recreate the service.

| Setting | Default | What it limits |
| --- | ---: | --- |
| `OPENSTUDIO_PUBLISH_DAILY` | 50 | Successful publications and corrections per member per UTC day |
| `OPENSTUDIO_PUBLISH_BYTES` | 8,000,000,000 | Bytes in the publication inventory, including shared fonts and runtimes |
| `OPENSTUDIO_PUBLISH_WRITES` | 800,000 | Object writes per UTC month, with room reserved to undo an interrupted publish |

Each numbered edition can use up to 50 MB, excluding shared files. At a limit, existing
charts remain available and a publisher or administrator can still take them down.
These settings cannot cap a provider bill. One page view can fetch several objects.
If you choose a bucket, monitor reads, writes and storage across the whole account.

## Use S3-compatible storage

Use a dedicated bucket that accepts path-style S3 requests signed with AWS Signature V4.
Grant read, write and delete access to its objects. The server never needs a bucket listing.
Serve the objects over HTTPS at a separate hostname with no editor cookies. For example,
put the following settings in the Compose environment file, replacing the sample values.

```dotenv
OPENSTUDIO_S3_ENDPOINT=https://objects.example.org
OPENSTUDIO_S3_REGION=us-east-1
OPENSTUDIO_S3_BUCKET=charts
OPENSTUDIO_S3_ACCESS_KEY_ID=replace-with-bucket-access-key-id
OPENSTUDIO_S3_SECRET_ACCESS_KEY=replace-with-bucket-secret
OPENSTUDIO_PUBLISH_URL=https://charts.example.org
```

The API endpoint is for the server. Readers only see the publication URL. No Worker,
Tunnel, zone ID or purge token is required. Set up your object host or reverse proxy to do the following.

- Resolve directory paths under `/c/` to their `index.html` and return 404 for unknown keys.
- Pass the stored content type and Cache-Control through. Stable files cache for one minute,
  numbered files for a day and shared hashed files for one year.
- Allow cross-origin frames and anonymous module and font requests. Apply the policy in
  [response-headers.json](rules/response-headers.json) with your own hostname. Omit the
  blanket noindex header if authors can choose whether their charts are indexed.
- Back up this bucket independently from the server folder. Restrict writes to OpenStudio.

## Use Cloudflare R2

Use the same bucket settings above. Replace the endpoint and region lines with one line,
`OPENSTUDIO_R2_ACCOUNT_ID=<your 32-character account ID>`. OpenStudio derives the R2
endpoint and uses signing region `auto`. Use an explicit endpoint for a jurisdiction-specific
bucket. Connect the public hostname to the R2 bucket and disable its development URL.
You can keep running the editor on your own server.

The optional purge settings below work with either storage backend when Cloudflare proxies
the reader hostname. Otherwise leave them unset and allow cached files to expire.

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
`Cache-Control` when it uploads it (`apps/api/src/publish/s3.ts`).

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

Use R2 Standard for the free storage allowance. To purge cached copies on takedown, set
`OPENSTUDIO_CF_ZONE_ID` and `OPENSTUDIO_CF_PURGE_TOKEN` together.

The [URL rewrite rules](https://developers.cloudflare.com/rules/transform/url-rewrite/reference/parameters/)
drop the query string before cache lookup. The browser still sees display parameters.
The server batches 30 URLs per call, below the [single-file purge limit](https://developers.cloudflare.com/cache/how-to/purge-cache/).
A failed purge stays in the journal for the next publication or restart. If you remove
the purge settings, the server logs a warning and drops pending purge requests. Cached
copies can remain available until they expire, up to a day for a numbered edition.

The default 8 GB and 800,000 reserved writes leave headroom under the
[R2 Standard monthly allowances](https://developers.cloudflare.com/r2/pricing/). Other buckets
and manual writes also count. Reads above 10 million Class B operations cost $0.36 per million.
Public misses are outside the server's controls. Monitor the account and consider a zone rate
limit on the reader host. For no metered bucket traffic, leave all bucket variables empty and
serve from disk.

## Verification without a cloud account

Run `bash deploy/publishing/check-storage.sh` with Bun and Node installed. The script
installs a pinned S3 test server in a temporary directory and runs the same contract
as the disk adapter on loopback. It checks that the reader works while the editor is down,
then republishes and takes both versions down after a restart. The normal server suite
also checks request signatures, metadata, refusal handling and timeouts.

For a shared public demo, see the [optional routing and operations guide](demo.md).
