import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { startTestServer } from "./helpers.js";

/**
 * The stateless transport contract (MCP spec revision 2026-07-28).
 *
 * This file replaces tests/session.test.ts. Those tests asserted the *mechanism*
 * we removed -- that a session id gets minted, that a stale one recovers, that a
 * bare tools/list is refused with 400. This asserts the observable behavior that
 * replaced it: any request stands alone, and the session surface is gone rather
 * than merely unused.
 *
 * Everything runs under NODE_ENV=production, because prod is where sessions used
 * to exist. Dev was already stateless, so a dev-only test would prove nothing.
 */
describe("stateless MCP transport (production)", () => {
  let baseUrl: string;
  let close: () => void;
  const originalNodeEnv = process.env.NODE_ENV;
  const realFetch = globalThis.fetch.bind(globalThis);

  const MCP_HEADERS = {
    "Content-Type": "application/json",
    // The SDK requires BOTH of these on POST and answers 406 otherwise, before
    // it looks at anything else. See the dedicated 406 test below.
    Accept: "application/json, text/event-stream",
    "X-API-Key": "od_live_test_key",
  };

  beforeAll(async () => {
    process.env.NODE_ENV = "production";

    // Stub fetch so the API key validator accepts our test key without a real
    // backend. Everything else (including MCP transport internals) passes through.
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
              JSON.stringify({ clerk_id: "user_session_test" }),
              {
                status: 200,
                headers: { "Content-Type": "application/json" },
              }
            );
          }
          return new Response(JSON.stringify({ detail: "Invalid API key" }), {
            status: 401,
          });
        }
        // Stubbed so the tools/call test can assert on real tool OUTPUT. Without
        // it that test only proves two error codes were absent, which holds even
        // if everything downstream failed -- and it would make an outbound
        // connection to an unset BACKEND_URL on every run.
        if (url.includes("/v1/categories")) {
          // Shape must match CategoriesResponse / CategoryItem in core/types.ts;
          // a loose stub silently produces an isError result instead.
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

  // THE central assertion. Replaces session.test.ts's "returns 400 for POST
  // without session ID and non-init request" -- the exact contract we inverted.
  // Asserts the body, not just the status: a 200 carrying an error payload or an
  // SSE stream would sail past a status-only check.
  it("serves tools/list with no session and no initialize handshake", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: MCP_HEADERS,
      body: JSON.stringify({ jsonrpc: "2.0", method: "tools/list", id: 7 }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");

    const body = await res.json();
    expect(body.error).toBeUndefined();
    expect(body.jsonrpc).toBe("2.0");
    expect(body.id).toBe(7);
    expect(Array.isArray(body.result?.tools)).toBe(true);
    expect(body.result.tools.length).toBeGreaterThan(0);
  });

  it("serves tools/call with no session", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: MCP_HEADERS,
      body: JSON.stringify({
        jsonrpc: "2.0",
        method: "tools/call",
        params: { name: "list_categories", arguments: {} },
        id: 8,
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.id).toBe(8);
    // Assert on real tool output, not merely on the absence of the two
    // session-error codes: "dispatched and succeeded" has to be distinguishable
    // from "dispatched and everything downstream exploded".
    expect(body.error).toBeUndefined();
    expect(body.result?.isError).not.toBe(true);
    const text = (body.result?.content ?? [])
      .map((c: { text?: string }) => c.text ?? "")
      .join("\n");
    expect(text).toContain("Economics");
  });

  it("issues no session id, even on initialize", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: MCP_HEADERS,
      body: JSON.stringify({
        jsonrpc: "2.0",
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0" },
        },
        id: 1,
      }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("mcp-session-id")).toBeNull();
  });

  // Previously this recovered the stale session via a synthetic initialize plus a
  // body replay. Now the header is simply irrelevant -- which is the entire point:
  // 769 recoveries in 30 days across 93 session ids all became ordinary requests.
  it("ignores a stale Mcp-Session-Id instead of recovering it", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { ...MCP_HEADERS, "Mcp-Session-Id": "long-expired-session" },
      body: JSON.stringify({ jsonrpc: "2.0", method: "tools/list", id: 9 }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.error).toBeUndefined();
    expect(Array.isArray(body.result?.tools)).toBe(true);
    // No replacement session is minted, so nothing is handed back to adopt.
    expect(res.headers.get("mcp-session-id")).toBeNull();
  });

  it("treats successive requests as independent", async () => {
    const call = () =>
      fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: MCP_HEADERS,
        body: JSON.stringify({ jsonrpc: "2.0", method: "tools/list", id: 1 }),
      }).then((r) => r.json());

    const [first, second, third] = await Promise.all([call(), call(), call()]);

    // Same answer every time, with no ordering or handshake dependency between
    // them. This is what makes the requests safe to spread across replicas.
    expect(first.result.tools.length).toBe(second.result.tools.length);
    expect(second.result.tools.length).toBe(third.result.tools.length);
  });

  describe("removed protocol surface", () => {
    // Mandatory mitigation: the SDK's GET handler ignores enableJsonResponse and
    // always opens a text/event-stream, and stateless mode skips its session
    // check. Left to the SDK, every idle GET would pin a fresh McpServer for up
    // to Traefik's 1h idle timeout with no session sweep left to reap it.
    it("rejects GET /mcp with 405 rather than opening an SSE stream", async () => {
      const res = await fetch(`${baseUrl}/mcp`, {
        method: "GET",
        headers: {
          Accept: "text/event-stream",
          "X-API-Key": "od_live_test_key",
        },
      });

      expect(res.status).toBe(405);
      expect(res.headers.get("content-type")).toContain("application/json");
      expect(res.headers.get("content-type")).not.toContain(
        "text/event-stream"
      );
      expect(res.headers.get("allow")).toBe("POST, OPTIONS");
      const body = await res.json();
      expect(body.error?.code).toBe(-32000);
    });

    it("rejects GET / with 405 as well", async () => {
      const res = await fetch(`${baseUrl}/`, {
        method: "GET",
        headers: {
          Accept: "text/event-stream",
          "X-API-Key": "od_live_test_key",
        },
      });
      expect(res.status).toBe(405);
    });

    // Replaces "returns 404 for DELETE with invalid session ID". Left to the SDK
    // this returns 200 after closing the transport created for this very request
    // -- reporting success for terminating a session that never existed.
    it("rejects DELETE with 405 (no session to terminate)", async () => {
      const res = await fetch(`${baseUrl}/mcp`, {
        method: "DELETE",
        headers: {
          "X-API-Key": "od_live_test_key",
          "Mcp-Session-Id": "non-existent-session",
        },
      });

      expect(res.status).toBe(405);
      const body = await res.json();
      expect(body.error?.code).toBe(-32000);
    });

    // The 405 must sit BEHIND auth, not in front of it. An unauthenticated
    // GET /mcp is a documented OAuth discovery entry point (AUTH.md: every auth
    // failure answers 401 with a WWW-Authenticate challenge pointing at our
    // resource metadata), and clients follow that challenge to find us. A 405
    // here would be a terminal reply that leaves them nowhere to go.
    //
    // This is the assertion that distinguishes the two route orderings; the 405
    // tests above all send X-API-Key, so they pass under either one.
    it("challenges an unauthenticated GET /mcp with 401, not 405", async () => {
      const res = await fetch(`${baseUrl}/mcp`, {
        method: "GET",
        headers: { Accept: "text/event-stream" },
      });

      expect(res.status).toBe(401);
      const challenge = res.headers.get("www-authenticate") ?? "";
      expect(challenge).toContain("Bearer");
      expect(challenge).toContain("resource_metadata");
    });

    it("challenges an unauthenticated DELETE /mcp with 401, not 405", async () => {
      const res = await fetch(`${baseUrl}/mcp`, { method: "DELETE" });

      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate") ?? "").toContain("Bearer");
    });

    // Why GET stays in CORS allowMethods even though /mcp answers 405 to it: the
    // cors() middleware is mounted on "*", so narrowing allowMethods to POST-only
    // would fail the cross-origin preflight browser-based clients send before
    // fetching this discovery document.
    it("still allows GET in the preflight for OAuth discovery", async () => {
      const res = await fetch(
        `${baseUrl}/.well-known/oauth-protected-resource`,
        {
          method: "OPTIONS",
          headers: {
            Origin: "https://claude.ai",
            "Access-Control-Request-Method": "GET",
          },
        }
      );

      expect(res.status).toBe(204);
      expect(res.headers.get("access-control-allow-methods") ?? "").toContain(
        "GET"
      );
    });

    // The SDK client sets Mcp-Protocol-Version unconditionally once a protocol
    // version is known (client/streamableHttp.js:69-71 _commonHeaders), so a
    // browser-based client preflights POST /mcp with it. If cors() doesn't echo
    // it back the browser fails the preflight and the request never leaves the
    // browser -- which is invisible in our logs, because nothing reaches us.
    //
    // Asserts on the echoed Access-Control-Allow-Headers rather than on the
    // config array, so this fails if the header list regresses for any reason.
    it("allows Mcp-Protocol-Version in the POST preflight", async () => {
      const res = await fetch(`${baseUrl}/mcp`, {
        method: "OPTIONS",
        headers: {
          Origin: "https://claude.ai",
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers":
            "content-type, authorization, mcp-protocol-version",
        },
      });

      expect(res.status).toBe(204);
      const allowed = (
        res.headers.get("access-control-allow-headers") ?? ""
      ).toLowerCase();
      expect(allowed).toContain("mcp-protocol-version");
      // The headers a real client actually sends alongside it.
      expect(allowed).toContain("content-type");
      expect(allowed).toContain("authorization");
    });

    // Replaces "CORS headers include Mcp-Session-Id". Advertising a header we
    // never issue tells clients we do sessions when we don't.
    it("no longer advertises Mcp-Session-Id in CORS", async () => {
      const res = await fetch(`${baseUrl}/mcp`, { method: "OPTIONS" });

      expect(res.status).toBe(204);
      expect(
        res.headers.get("access-control-expose-headers") ?? ""
      ).not.toContain("Mcp-Session-Id");
      expect(
        res.headers.get("access-control-allow-headers") ?? ""
      ).not.toContain("Mcp-Session-Id");
    });
  });

  // Guards against a false green. The SDK's Accept check runs before session or
  // enableJsonResponse logic, so a request missing text/event-stream gets 406 no
  // matter how stateless we are. Without this test, a "200" assertion written
  // with incomplete headers fails at 406 and the tempting fix is to assert 406
  // and declare statelessness proven.
  it("still requires both Accept types (406), independent of statelessness", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-API-Key": "od_live_test_key",
      },
      body: JSON.stringify({ jsonrpc: "2.0", method: "tools/list", id: 1 }),
    });

    expect(res.status).toBe(406);
  });
});
