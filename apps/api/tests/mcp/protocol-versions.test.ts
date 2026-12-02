import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { startTestServer } from "./helpers.js";

/**
 * Both protocol eras must be served from the same endpoint.
 *
 * This exists because of a live prod outage: the server ran on SDK v1, whose
 * ceiling is `2025-11-25`, so every client that advertised the newer revision
 * was turned away with `Unsupported protocol version: 2026-07-28` -- 32
 * rejections inside one hour of real traffic. The v2 migration fixed that, but
 * the fix is only half the requirement. claude.ai and the ChatGPT connector are
 * still live on the 2025-era `initialize` handshake, so the endpoint has to
 * answer both without either one noticing the other exists.
 *
 * Runs under NODE_ENV=production because that is the configuration that broke.
 */
describe("MCP protocol version compatibility", () => {
  let baseUrl: string;
  let close: () => void;
  const originalNodeEnv = process.env.NODE_ENV;
  const realFetch = globalThis.fetch.bind(globalThis);

  const BASE_HEADERS = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "X-API-Key": "od_live_test_key",
  };

  /**
   * The 2026-07-28 per-request envelope. The revision has no `initialize`
   * handshake, so every request carries the context that handshake used to
   * establish; the server rejects the request outright if any key is missing.
   */
  const ENVELOPE = {
    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    "io.modelcontextprotocol/clientCapabilities": {},
    "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0" },
  };

  const post = (headers: Record<string, string>, body: unknown) =>
    fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { ...BASE_HEADERS, ...headers },
      body: JSON.stringify(body),
    });

  beforeAll(async () => {
    process.env.NODE_ENV = "production";

    vi.stubGlobal(
      "fetch",
      async (
        input: RequestInfo | URL,
        init?: RequestInit
      ): Promise<Response> => {
        const url =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : (input as Request).url;
        if (url.includes("/v1/me")) {
          const authHeader =
            (init?.headers as Record<string, string>)?.["Authorization"] ?? "";
          if (authHeader.includes("od_live_test")) {
            return new Response(
              JSON.stringify({ clerk_id: "user_protocol_test" }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            );
          }
          return new Response(JSON.stringify({ detail: "Invalid API key" }), {
            status: 401,
          });
        }
        if (url.includes("/v1/categories")) {
          return new Response(
            JSON.stringify({
              categories: [
                {
                  slug: "economics",
                  name: "Economics",
                  description: "Economic indicators",
                  icon: "chart",
                  dataset_count: 42,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return realFetch(input as Parameters<typeof realFetch>[0], init);
      }
    );

    vi.resetModules();
    const { createApp } = await import("../src/app.js");
    const { app } = createApp();
    ({ baseUrl, close } = await startTestServer(app));
  });

  afterAll(() => {
    close();
    vi.unstubAllGlobals();
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
    vi.resetModules();
  });

  describe("legacy era (2025 initialize handshake)", () => {
    // Every version an already-connected client may negotiate. These are the
    // versions in the SDK's SUPPORTED_PROTOCOL_VERSIONS list, and dropping any
    // of them would strand live connectors.
    const LEGACY_VERSIONS = [
      "2025-11-25",
      "2025-06-18",
      "2025-03-26",
      "2024-11-05",
      "2024-10-07",
    ];

    it.each(LEGACY_VERSIONS)("negotiates %s on initialize", async (version) => {
      const res = await post(
        {},
        {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: version,
            capabilities: {},
            clientInfo: { name: "test", version: "1.0" },
          },
        }
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.error).toBeUndefined();
      // The server must echo the client's version, not silently upgrade it.
      expect(body.result?.protocolVersion).toBe(version);
      expect(body.result?.serverInfo?.name).toBe("opendata");
    });

    it.each(LEGACY_VERSIONS)(
      "serves tools/call under the %s header",
      async (version) => {
        const res = await post(
          { "Mcp-Protocol-Version": version },
          {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: { name: "list_categories", arguments: {} },
          }
        );

        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.error).toBeUndefined();
        expect(body.result?.isError).not.toBe(true);
        const text = (body.result?.content ?? [])
          .map((c: { text?: string }) => c.text ?? "")
          .join("\n");
        expect(text).toContain("Economics");
      }
    );

    /**
     * Regression guard on the response media type, not just the status.
     *
     * `createMcpHandler`'s built-in legacy fallback would serve these same
     * requests, but over a transport built without `enableJsonResponse` -- so
     * every legacy reply would arrive as an SSE `text/event-stream` frame
     * instead of a JSON body. That is a silent wire change for every connector
     * currently in production, which is why app.ts routes legacy traffic to its
     * own transport instead. If someone deletes that routing and leans on the
     * default, this test is what fails.
     */
    it("answers legacy traffic as application/json, not SSE", async () => {
      const res = await post(
        { "Mcp-Protocol-Version": "2025-11-25" },
        { jsonrpc: "2.0", id: 3, method: "tools/list", params: {} }
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("application/json");
      const body = await res.json();
      expect(Array.isArray(body.result?.tools)).toBe(true);
      expect(body.result.tools.length).toBeGreaterThan(0);
    });
  });

  describe("modern era (2026-07-28)", () => {
    /**
     * The exact request that used to fail in production. Before the v2
     * migration this returned `Unsupported protocol version: 2026-07-28`.
     */
    it("accepts a 2026-07-28 request instead of rejecting the version", async () => {
      const res = await post(
        {
          "Mcp-Protocol-Version": "2026-07-28",
          "Mcp-Method": "tools/list",
        },
        {
          jsonrpc: "2.0",
          id: 4,
          method: "tools/list",
          params: { _meta: ENVELOPE },
        }
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.error).toBeUndefined();
      expect(JSON.stringify(body)).not.toContain(
        "Unsupported protocol version"
      );
      expect(Array.isArray(body.result?.tools)).toBe(true);
      expect(body.result.tools.length).toBeGreaterThan(0);
    });

    it("serves tools/call with the Mcp-Method and Mcp-Name headers", async () => {
      const res = await post(
        {
          "Mcp-Protocol-Version": "2026-07-28",
          "Mcp-Method": "tools/call",
          "Mcp-Name": "list_categories",
        },
        {
          jsonrpc: "2.0",
          id: 5,
          method: "tools/call",
          params: {
            name: "list_categories",
            arguments: {},
            _meta: ENVELOPE,
          },
        }
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.error).toBeUndefined();
      expect(body.result?.isError).not.toBe(true);
      const text = (body.result?.content ?? [])
        .map((c: { text?: string }) => c.text ?? "")
        .join("\n");
      expect(text).toContain("Economics");
    });

    /**
     * The revision's discovery entry point, which replaces `initialize`. A
     * client that calls it is asking what the server can do before sending any
     * real request, so an error here strands it exactly as the version
     * rejection did.
     */
    it("answers server/discover", async () => {
      const res = await post(
        {
          "Mcp-Protocol-Version": "2026-07-28",
          "Mcp-Method": "server/discover",
        },
        {
          jsonrpc: "2.0",
          id: 6,
          method: "server/discover",
          params: { _meta: ENVELOPE },
        }
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.error).toBeUndefined();
      expect(body.result?.supportedVersions).toContain("2026-07-28");
      // 2026-07-28 moved server identity off the result and into the `_meta`
      // envelope, where it rides on every response rather than only the
      // handshake's.
      expect(
        body.result?._meta?.["io.modelcontextprotocol/serverInfo"]?.name
      ).toBe("opendata");
      expect(body.result?.instructions).toContain("OpenData");
    });

    it("still carries the MCP Apps ui.resourceUri metadata on tools", async () => {
      const res = await post(
        { "Mcp-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/list" },
        {
          jsonrpc: "2.0",
          id: 7,
          method: "tools/list",
          params: { _meta: ENVELOPE },
        }
      );

      const body = await res.json();
      const categories = (
        body.result.tools as Array<{
          name: string;
          _meta?: { ui?: { resourceUri?: string } };
        }>
      ).find((t) => t.name === "list_categories");

      // MCP Apps rides on a separate protocol track from the core spec, so the
      // era switch must not disturb the iframe layer's metadata.
      expect(categories?._meta?.ui?.resourceUri).toBe(
        "ui://opendata/categories"
      );
    });

    /**
     * SEP-2549 cache hints. Without a declared hint the SDK emits the
     * conservative default (`ttlMs: 0`, `cacheScope: "private"`) on every
     * cacheable result, so a client re-fetches the tool list every turn. The
     * tool list is auth-independent -- all 14 tools are registered
     * unconditionally -- so it is safe for a shared cache to hold it.
     */
    it.each([
      ["tools/list", 3_600_000],
      ["prompts/list", 3_600_000],
      ["resources/list", 3_600_000],
    ])("declares a public %s cache hint", async (method, ttlMs) => {
      const res = await post(
        { "Mcp-Protocol-Version": "2026-07-28", "Mcp-Method": method },
        { jsonrpc: "2.0", id: 10, method, params: { _meta: ENVELOPE } }
      );

      const body = await res.json();
      expect(body.error).toBeUndefined();
      expect(body.result?.ttlMs).toBe(ttlMs);
      expect(body.result?.cacheScope).toBe("public");
    });

    it("declares a public resources/read cache hint for the App bundle", async () => {
      const res = await post(
        {
          "Mcp-Protocol-Version": "2026-07-28",
          "Mcp-Method": "resources/read",
          "Mcp-Name": "ui://opendata/chart",
        },
        {
          jsonrpc: "2.0",
          id: 11,
          method: "resources/read",
          params: { uri: "ui://opendata/chart", _meta: ENVELOPE },
        }
      );

      const body = await res.json();
      expect(body.error).toBeUndefined();
      expect(body.result?.ttlMs).toBe(900_000);
      expect(body.result?.cacheScope).toBe("public");
    });
  });

  /**
   * Cache fields belong to the 2026-07-28 revision only. The hint travels to
   * the encode seam on a symbol-keyed property, so the 2025-era codec has no
   * cache path at all -- this pins that nothing leaks into a legacy reply.
   */
  it.each(["tools/list", "prompts/list", "resources/list"])(
    "leaks no cache fields into a legacy %s reply",
    async (method) => {
      const res = await post(
        { "Mcp-Protocol-Version": "2025-11-25" },
        { jsonrpc: "2.0", id: 12, method, params: {} }
      );

      const body = await res.json();
      expect(body.error).toBeUndefined();
      expect(body.result).not.toHaveProperty("ttlMs");
      expect(body.result).not.toHaveProperty("cacheScope");
    }
  );

  it("leaks no cache fields into a legacy resources/read reply", async () => {
    const res = await post(
      { "Mcp-Protocol-Version": "2025-11-25" },
      {
        jsonrpc: "2.0",
        id: 13,
        method: "resources/read",
        params: { uri: "ui://opendata/chart" },
      }
    );

    const body = await res.json();
    expect(body.error).toBeUndefined();
    expect(body.result).not.toHaveProperty("ttlMs");
    expect(body.result).not.toHaveProperty("cacheScope");
  });

  /**
   * Both eras reaching the same tools is the actual product requirement: a
   * single registration path, served twice. If the two legs ever drift onto
   * different factories, this catches it.
   */
  it("exposes the identical tool set to both eras", async () => {
    const legacy = await post(
      { "Mcp-Protocol-Version": "2025-11-25" },
      { jsonrpc: "2.0", id: 8, method: "tools/list", params: {} }
    ).then((r) => r.json());

    const modern = await post(
      { "Mcp-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/list" },
      {
        jsonrpc: "2.0",
        id: 9,
        method: "tools/list",
        params: { _meta: ENVELOPE },
      }
    ).then((r) => r.json());

    const names = (b: { result: { tools: Array<{ name: string }> } }) =>
      b.result.tools.map((t) => t.name).sort();

    expect(names(modern)).toEqual(names(legacy));
    expect(names(legacy).length).toBeGreaterThan(0);
  });
});
