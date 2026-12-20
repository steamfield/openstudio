# Phase 0 provider spike

Run from the worktree root:

```sh
bun install --frozen-lockfile
bun run --cwd packages/assistant spike
```

Choose a provider and transport, paste a key, enter a tool-capable model, and click
**Run**. A custom endpoint takes its API base URL, including `/v1` when required.
The key must be nonempty; enter a dummy value for an unauthenticated local server.
The password input uses `autocomplete="new-password"`; Run is a button click, not
form submission. Keys stay in page memory and are never read from the environment.

## Read the two turns

The first request asks for `set_title { title: "Provider spike" }`. The page displays
the title, returns `Title set`, then streams the model's answer. Labelled outputs
assemble each turn's text and thinking as they arrive, with a separate turn-two
final answer. Request bodies retain real tool-call and reasoning ids for comparison;
credential headers and key-shaped strings are removed. Raw SSE events and stop
reasons remain visible alongside the assembled text.

**Official SDK** dynamically imports the selected SDK and calls its typed streaming
method: `chat.completions.create`, `messages.create`, or `generateContentStream`.
Turns are built from objects actually yielded by the SDK, including extension
fields it retains. Gemini receives native `contents` with signed parts,
`config.tools`, and `config.thinkingConfig` through typed parameters, exercising
its own conversion. No raw body overrides that conversion. **Raw fetch** builds turns
from captured wire payloads. Both modes tee the response; raw frames retain their
original CRLF/LF line endings and separators, normalizing only for parsing.

Anthropic uses the same explicit API-version header in both modes.

The SDK evidence output shows its yielded objects and paths/values present on the
wire but absent or changed in those yields, including `reasoning_details`,
`signature_delta` and `thoughtSignature`. This comparison matches leaf values and
occurrence counts at each path across the stream; it also reports SDK field
renaming or normalization. Missing fields are not silently restored from the wire.
Check request two to see what the SDK then serializes. The comparison appears when
consumption finishes or fails; partial wire and SDK recordings remain available
after a failure. No run makes more than two requests; retries are disabled.

Enable **Request reasoning / thinking** only on supported models. This sends
OpenRouter `reasoning.enabled`, OpenAI/custom `reasoning_effort: "medium"`, Anthropic
thinking with a 1,024-token budget and 4,096-token output limit, or Gemini
`includeThoughts`. Chat Completions requests also set
`stream_options: { include_usage: true }`. Unsupported settings show provider errors.

## Build and serve over HTTPS

```sh
bun run --cwd packages/assistant spike:build
```

This writes `packages/assistant/spike/dist/`, covered by the root `dist/` gitignore.
Environment files are disabled. Relative asset URLs allow hosting at a Pages
preview subpath. To exercise HTTPS to `http://localhost`, use a non-loopback page
origin on the same computer where the browser and local model server run.
A loopback page such as `https://localhost` does not establish that result.

For a LAN preview on macOS, install [mkcert](https://github.com/FiloSottile/mkcert),
then run these commands from the worktree root. Replace the example IP with your
active LAN address (`ipconfig getifaddr en0` lists the usual Wi-Fi interface):

```sh
spike_host=192.168.1.23
mkcert -install
mkcert -cert-file /tmp/openstudio-spike-cert.pem -key-file /tmp/openstudio-spike-tls-key.pem "$spike_host"
bun --eval '
import { readFileSync } from "node:fs";
import { preview } from "vite";
const server = await preview({
  configFile: false, envDir: false, root: "packages/assistant/spike",
  preview: {
    host: "0.0.0.0", port: 4173, strictPort: true,
    https: {
      cert: readFileSync("/tmp/openstudio-spike-cert.pem"),
      key: readFileSync("/tmp/openstudio-spike-tls-key.pem")
    }
  }
});
server.printUrls();
'
```

Open `https://192.168.1.23:4173/` using your substituted IP in the browser on that
computer. Confirm the certificate is trusted, choose the custom endpoint, and
enter `http://localhost:11434/v1` (Ollama), `http://localhost:1234/v1` (LM Studio),
or your vLLM address. Permit local/loopback network access when prompted and record
the outcome. The files in `/tmp` are TLS certificates, never provider keys; keep
them outside the served directory. Stop preview with Ctrl-C when finished.

The installed Vite CLI has no `preview --https` flag; its
[`preview.https` option](https://vite.dev/config/preview-options#preview-https)
is supplied through the API above. Alternatively, upload the contents of `dist/`
to an existing HTTPS Pages preview, open that preview on the computer running the
local server, and allow that exact preview origin in the server's CORS settings.

## Configure local-server CORS

The allowed origin is the page's scheme, host and port, without a path, for example
`https://192.168.1.23:4173` or `https://your-preview.example`. Restart the server after
changing its setting; it can continue listening only on localhost.

- **Ollama:** set `OLLAMA_ORIGINS=https://192.168.1.23:4173` when launching
  `ollama serve`. For the macOS app, use
  `launchctl setenv OLLAMA_ORIGINS 'https://192.168.1.23:4173'`, then restart the app.
  See [Ollama origin configuration](https://docs.ollama.com/faq#how-can-i-allow-additional-web-origins-to-access-ollama).
- **LM Studio:** turn on **Enable CORS** in the Developer server settings, or start
  it with `lms server start --cors`. See
  [LM Studio server settings](https://lmstudio.ai/docs/developer/core/server/settings)
  and [the CLI flag](https://lmstudio.ai/docs/cli/serve/server-start).
- **vLLM:** add `--allowed-origins https://192.168.1.23:4173` to your existing
  `vllm serve <model>` command. Its `--allowed-methods` must permit POST and
  `--allowed-headers` must permit the headers in the browser's preflight, including
  Authorization, Content-Type and SDK-added headers; their defaults allow all.
  See [vLLM serving options](https://docs.vllm.ai/en/latest/cli/serve/).

A failed OPTIONS response, missing/mismatched `Access-Control-Allow-Origin`, or
missing allowed methods/headers in DevTools points to server CORS. A denied
local/loopback-network permission or explicit browser Local Network Access block
points to LNA; re-enable that site's permission and retry. Chrome's
[LNA guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)
distinguishes this permission from ordinary CORS. An explicit mixed-content block
is a separate browser restriction. A plain fetch `TypeError` cannot distinguish
these causes from a stopped server: inspect DevTools and server logs. A readable
HTTP status and provider message reached the API, rather than failing at CORS/LNA.

## Save evidence in RFC 19

**Download recording** saves provider, transport, model, ISO date, page origin and
HTTP exchanges. Its filename includes those same fields. Exchanges include the
request, filtered headers, original SSE frames, parsed payloads, SDK yields and
any SDK differences. Downloads remain available after partial failures. Before a
blob is created, redaction removes the current key, other key-shaped/masked tokens,
credential headers, ids, organization ids, project numbers and ErrorInfo consumers.
Native ids remain in the page's request display; replacement is for downloads only.
Opaque reasoning signatures are retained. Object URLs are revoked after a delay.
No browser storage, analytics or product entry point is used; reload clears memory.

In [RFC 19](../../../plans/archive/technical/19-ai-assistant.md), add one **phase 0 results
row per provider** under **Provider access, verified**. Record date, browser/version,
origin, model, SDK/fetch mode, pass/fail, status/message, tool result, both stop
reasons, final answer, and any SDK loss/conversion. Include OpenRouter-to-Claude and
OpenRouter-to-Gemini 3, native thinking/signature/reasoning round trips, Anthropic's
browser-access header, and the HTTPS-to-localhost CORS/LNA outcome.

```sh
bun run --cwd packages/assistant spike:sizes
```

Put all **three gzipped sizes beside the SDK/fetch sentence in Modules and
boundaries**, with the SDK/fetch decision. The script builds minified browser SDK
constructors in memory, with environment files disabled and nested lazy imports
inlined into one chunk per SDK. These are standalone costs, not incremental product
bundle costs. After reviewing each redacted recording, place it in
`packages/assistant/test/recordings/`; the spike never writes there. Live-provider
outcomes require the author's own keys and are not CI checks.
