import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { startTestServer } from "./helpers.js";

/**
 * Origin validation, per MCP `2026-07-28` (Streamable HTTP, Security & Endpoint):
 *
 *   "Servers MUST validate the `Origin` header on all incoming connections to
 *    prevent DNS rebinding attacks."
 *   "If the `Origin` header is present and invalid, servers MUST respond with
 *    HTTP 403 Forbidden."
 *
 * This is NOT what hono's cors() does. It sets Access-Control-Allow-Origin on a
 * match and omits it otherwise, with no else branch and no rejection, so the
 * request still executes. That leaves enforcement to the browser and does
 * nothing about curl, a rebound DNS name, or any native client. Before the
 * guard existed, a POST with `Origin: https://evil.example.com` was verified to
 * return 200 with all 12 tools.
 *
 * Config is read at module scope, so MCP_ALLOWED_ORIGINS has to be set before
 * importing config.js -- hence a dedicated file rather than a block inside
 * stateless-transport.test.ts.
 */
const GOOD_ORIGIN = "https://claude.ai";
const BAD_ORIGIN = "https://evil.example.com";

const MCP_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json, text/event-stream",
  "X-API-Key": "od_live_test_key",
};

const TOOLS_LIST = JSON.stringify({
  jsonrpc: "2.0",
  method: "tools/list",
  id: 1,
});

function stubAuthFetch() {
  const realFetch = globalThis.fetch.bind(globalThis);
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : (input as Request).url;
      if (url.includes("/v1/me")) {
        return new Response(JSON.stringify({ clerk_id: "user_origin_test" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return realFetch(input as Parameters<typeof realFetch>[0], init);
    }
  );
}

describe("Origin validation with an allowlist configured", () => {
  let baseUrl: string;
  let close: () => void;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeAll(async () => {
    process.env.NODE_ENV = "production";
    process.env.MCP_ALLOWED_ORIGINS = `${GOOD_ORIGIN}, https://chatgpt.com`;
    stubAuthFetch();

    vi.resetModules();
    const { createApp } = await import("../src/app.js");
    ({ baseUrl, close } = await startTestServer(createApp().app));
  });

  afterAll(() => {
    close();
    vi.unstubAllGlobals();
    delete process.env.MCP_ALLOWED_ORIGINS;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    vi.resetModules();
  });

  // THE assertion. A valid API key is deliberately supplied: the point is that
  // Origin is checked independently of auth, so a token stolen by a rebound
  // origin still doesn't get to call tools.
  it("rejects a disallowed Origin with 403, even with valid credentials", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { ...MCP_HEADERS, Origin: BAD_ORIGIN },
      body: TOOLS_LIST,
    });

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error?.message).toContain("Origin");
    // No tool inventory leaks to a hostile origin.
    expect(body.result).toBeUndefined();
  });

  it("serves an allowed Origin normally", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { ...MCP_HEADERS, Origin: GOOD_ORIGIN },
      body: TOOLS_LIST,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.result.tools.length).toBeGreaterThan(0);
  });

  // Whitespace around comma-separated entries must not silently disable an
  // origin -- "a, b" is the natural way to write the env var.
  it("trims whitespace in the allowlist", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { ...MCP_HEADERS, Origin: "https://chatgpt.com" },
      body: TOOLS_LIST,
    });
    expect(res.status).toBe(200);
  });

  // The spec conditions the 403 on the header being "present and invalid".
  // mcp-remote and CLI clients send no Origin at all and must keep working.
  it("allows a request with no Origin header", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: MCP_HEADERS,
      body: TOOLS_LIST,
    });
    expect(res.status).toBe(200);
  });

  // Covers every method, not just the POSTs the SDK transport sees. GET/DELETE
  // are answered by our own 405 handler and never reach validateRequestHeaders,
  // so a transport-level guard alone would leave them unprotected.
  it("rejects a disallowed Origin on GET too, ahead of the 405", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "GET",
      headers: { "X-API-Key": "od_live_test_key", Origin: BAD_ORIGIN },
    });
    expect(res.status).toBe(403);
  });
});

describe("Origin validation with no allowlist configured", () => {
  let baseUrl: string;
  let close: () => void;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeAll(async () => {
    process.env.NODE_ENV = "production";
    delete process.env.MCP_ALLOWED_ORIGINS;
    stubAuthFetch();

    vi.resetModules();
    const { createApp } = await import("../src/app.js");
    ({ baseUrl, close } = await startTestServer(createApp().app));
  });

  afterAll(() => {
    close();
    vi.unstubAllGlobals();
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    vi.resetModules();
  });

  // Opt-in by design. Enforcing by default would break every deployment that
  // has not set MCP_ALLOWED_ORIGINS the moment this ships, which is a worse
  // outcome than the status quo it replaces. Documented as a deliberate gap.
  it("allows any Origin when the allowlist is empty", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { ...MCP_HEADERS, Origin: BAD_ORIGIN },
      body: TOOLS_LIST,
    });
    expect(res.status).toBe(200);
  });
});

describe("Origin validation in dev with no allowlist configured", () => {
  let baseUrl: string;
  let close: () => void;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeAll(async () => {
    process.env.NODE_ENV = "development";
    delete process.env.MCP_ALLOWED_ORIGINS;
    stubAuthFetch();

    vi.resetModules();
    const { createApp } = await import("../src/app.js");
    ({ baseUrl, close } = await startTestServer(createApp().app));
  });

  afterAll(() => {
    close();
    vi.unstubAllGlobals();
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    vi.resetModules();
  });

  // Dev serves unauthenticated requests as dev-user, so without this a
  // rebinding page could call tools against a developer's machine.
  it("rejects a non-loopback Origin", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { ...MCP_HEADERS, Origin: BAD_ORIGIN },
      body: TOOLS_LIST,
    });
    expect(res.status).toBe(403);
  });

  it.each([
    "http://localhost:5173",
    "http://127.0.0.1:3001",
    "http://[::1]:6274",
  ])("allows the loopback Origin %s", async (origin) => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { ...MCP_HEADERS, Origin: origin },
      body: TOOLS_LIST,
    });
    expect(res.status).toBe(200);
  });

  it("allows a request with no Origin header", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: MCP_HEADERS,
      body: TOOLS_LIST,
    });
    expect(res.status).toBe(200);
  });
});
