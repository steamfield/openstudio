# Phase 0 provider spike

Run from the worktree root:

```sh
bun install --frozen-lockfile
bun run --cwd packages/assistant spike
```

Open the Vite URL, choose a provider and transport, paste a key, enter a model that
supports tools, and press **Run**. For an OpenAI-compatible endpoint, enter its API
base URL, including `/v1` when the server expects it. This spike requires a nonempty
key even for local endpoints; use a dummy value if the server needs no authentication.

The first request asks for `set_title { title: "Provider spike" }`. The page validates
and displays the title, returns `Title set`, then streams the model's answer.
Both request bodies, every SSE event and stop reasons appear below the form.
A missing tool call, another tool call on turn two, a truncated stream, or an HTTP
failure ends the run with a visible message. HTTP errors include status and the
provider's response. A browser network/CORS failure has no HTTP status to report.

Run each model with **Official SDK** and **Raw fetch**. SDKs are imported only on an
SDK run. OpenAI and Anthropic use their public streaming request API to keep native
JSON extensions; Gemini uses `models.generateContentStream` with `extraBody` to
preserve native parts. Both transports tee the actual response body. No run makes
more than two requests; SDK retries are disabled.

Enable **Request reasoning / thinking** on models that support it. This sends
OpenRouter `reasoning.enabled`, OpenAI/custom `reasoning_effort: "medium"`, Anthropic
extended thinking with a 1,024-token budget and a 4,096-token output limit, or Gemini
`includeThoughts`. Unsupported settings appear as provider errors; leave the box
off for models without thinking support. Inspect request two for Anthropic thinking
blocks and signatures, Gemini signed parts, or OpenRouter `reasoning_details`.

**Download recording** saves JSON exchanges with URL, HTTP status, request,
noncredential request headers, and SSE events (`frame` plus parsed `payload`).
It remains available after a partial failure. Redaction happens before creating
the download: the current key and credential headers are removed, and response
and tool-call ids are replaced consistently across both requests and events.
Opaque reasoning signatures remain intact so later adapters can replay them.
Keys are entered only in the password field and kept in page memory. The spike
uses no environment keys, browser storage, analytics or product entry points.
Reloading clears the key and recordings.

Measure the SDK constructors with independent, minified Vite browser builds:

```sh
bun run --cwd packages/assistant spike:sizes
```

The script builds in memory with environment-file loading disabled. Each SDK's
nested dynamic imports are bundled into its single entry chunk; it prints three
gzipped sizes, one per SDK. These are standalone SDK costs, not incremental costs
inside the product bundle. To check the whole page without writing build output:

```sh
bun --eval "import { build } from 'vite'; await build({ root: 'packages/assistant/spike', envDir: false, build: { write: false } });"
```

In [RFC 19](../../../plans/technical/19-ai-assistant.md), record:

- Date, browser/version, page origin, provider, model and SDK/fetch mode; success or
  failure, status/message, tool result, stop reasons, and visible final answer.
- Both OpenRouter-to-Claude and OpenRouter-to-Gemini 3 runs; whether native thinking,
  thought signatures and `reasoning_details` survive request two unchanged.
- Anthropic's browser-access/CORS outcome and each other provider's CORS outcome.
- An HTTPS-hosted copy calling an HTTP localhost endpoint, including Local Network
  Access prompts or mixed-content refusals. Serving only over localhost cannot
  establish the Pages-origin result.
- The three gzipped sizes and the resulting SDK/fetch choice.

After reviewing each redacted recording, place it in
`packages/assistant/test/recordings/` with provider/model/transport in its filename.
That directory belongs to later adapter work; the spike never writes there.
Live-provider outcomes and recordings require the author's own keys and are not CI checks.
