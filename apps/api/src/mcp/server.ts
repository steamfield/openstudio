import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { randomUUID } from "node:crypto";
import {
  WebStandardStreamableHTTPServerTransport,
  createMcpHandler,
  isLegacyRequest,
} from "@modelcontextprotocol/server";
import { config } from "./config.js";
import { createMcpServer, resolveUserId } from "./server.js";
import { registerOAuthMetadataRoutes } from "./auth/oauth-metadata.js";
import { createAuthMiddleware } from "./auth/middleware.js";
import { sanitizeToolArgs } from "./tools/log-redact.js";
import {
  trackToolCall,
  captureInitialize,
  captureToolsList,
} from "./analytics.js";
import { logger } from "./logger.js";
import {
  trace,
  context,
  SpanStatusCode,
  runWithClientAttribution,
  runWithRequestId,
} from "./telemetry.js";
import { VERSION } from "./version.js";

export interface AppContext {
  app: Hono;
}

/**
 * The SDK's own prefix on a tool-input validation failure. `validateToolInput`
 * throws `ProtocolError(InvalidParams, "Input validation error: Invalid
 * arguments for tool <name>: <issues>")`, and the `tools/call` handler catches
 * it and returns `createToolError(message)` -- an `isError: true` tool result,
 * NOT a JSON-RPC -32602. So the only place this is observable from outside the
 * SDK is the response body, which is what the seam below reads.
 */
const INPUT_VALIDATION_PREFIX = "Input validation error:";

interface ToolCallRequest {
  id: unknown;
  name: string;
  args: Record<string, unknown>;
}

const LIFECYCLE_METHODS = ["initialize", "notifications/initialized", "ping"];

/**
 * Classify a JSON-RPC request body for telemetry: which method(s) it carries
 * and whether that's a tool call, a lifecycle handshake, or other protocol
 * traffic.
 */
export interface JsonRpcClassification {
  methods: string[];
  jsonrpc_method: string;
  jsonrpc_kind: "tool_call" | "protocol" | "lifecycle";
}

export function classifyJsonRpcBody(
  body: unknown
): JsonRpcClassification | null {
  const messages = Array.isArray(body) ? body : [body];
  const methods: string[] = [];
  for (const message of messages) {
    if (!message || typeof message !== "object") continue;
    const method = (message as Record<string, unknown>).method;
    if (typeof method === "string") methods.push(method);
  }
  if (methods.length === 0) return null;

  const kind = methods.includes("tools/call")
    ? "tool_call"
    : methods.every((method) => LIFECYCLE_METHODS.includes(method))
      ? "lifecycle"
      : "protocol";

  return { methods, jsonrpc_method: methods.join(","), jsonrpc_kind: kind };
}

/** The tools/call messages in a request body (single message or a batch). */
function toolCallRequests(body: unknown): ToolCallRequest[] {
  const messages = Array.isArray(body) ? body : [body];
  const calls: ToolCallRequest[] = [];
  for (const message of messages) {
    if (!message || typeof message !== "object") continue;
    const msg = message as Record<string, unknown>;
    if (msg.method !== "tools/call") continue;
    const params = (msg.params ?? {}) as Record<string, unknown>;
    if (typeof params.name !== "string") continue;
    const args = params.arguments;
    calls.push({
      id: msg.id,
      name: params.name,
      args:
        args && typeof args === "object" && !Array.isArray(args)
          ? (args as Record<string, unknown>)
          : {},
    });
  }
  return calls;
}

/**
 * Report tool-input validation failures to Loki and PostHog.
 *
 * Validation runs inside the SDK before our handlers, so these failures never
 * reach `withToolTracking` and would otherwise be invisible: tool output is not
 * logged, so a failed call left no trace at all. This is the only telemetry for
 * them.
 *
 * `status: "invalid_input"` is deliberately distinct from `"error"`. A sample
 * week showed 14 of 15 of these were ordinary agent retries (a missing arg on
 * an otherwise valid call), so counting them as server errors poisons
 * error-rate dashboards. Nothing here calls captureToolError either.
 *
 * Both protocol legs pass through here, and both answer JSON, so one seam
 * covers the modern and 2025-era transports. The response body is only read
 * when the request actually carried a `tools/call` (and answered JSON), so
 * ordinary traffic pays a header check and nothing more.
 */
async function reportValidationFailures(
  body: unknown,
  response: Response,
  userId: string | undefined
): Promise<void> {
  const calls = toolCallRequests(body);
  if (calls.length === 0) return;
  if (!response.headers.get("content-type")?.includes("application/json"))
    return;

  let payload: unknown;
  try {
    payload = await response.clone().json();
  } catch {
    return;
  }

  const resolvedUserId = resolveUserId(userId);

  for (const entry of Array.isArray(payload) ? payload : [payload]) {
    if (!entry || typeof entry !== "object") continue;
    const message = entry as Record<string, unknown>;
    const result = message.result as
      | { isError?: boolean; content?: Array<{ text?: string }> }
      | undefined;
    if (!result?.isError) continue;

    // Batches keep responses id-matched; a lone call needs no matching.
    const call =
      calls.find((c) => c.id === message.id) ??
      (calls.length === 1 ? calls[0] : undefined);
    if (!call) continue;

    // Match the SDK's full message shape, tool name included, so a handler
    // error that merely echoes the generic prefix (e.g. a proxied backend
    // detail) is not double-reported on top of withToolTracking's "error".
    const text = result.content?.find((c) => typeof c?.text === "string")?.text;
    const prefix = `${INPUT_VALIDATION_PREFIX} Invalid arguments for tool ${call.name}:`;
    if (!text?.startsWith(prefix)) continue;

    // Reporting must never convert a served response into a 500.
    try {
      logger.warn(
        {
          tool: call.name,
          user_id: resolvedUserId,
          status: "validation_error",
          error: text,
          args: sanitizeToolArgs(call.args),
        },
        "Tool input validation failed"
      );

      trackToolCall({
        tool: call.name,
        userId: resolvedUserId,
        status: "invalid_input",
        latencyMs: 0,
        error: "INPUT_VALIDATION",
      });
    } catch {
      // Swallow: the tool response has already been produced.
    }
  }
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isLoopbackOrigin(origin: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(origin).hostname);
  } catch {
    return false;
  }
}

// The SDK's own 4 MiB cap doesn't apply when we hand it a pre-parsed body,
// and Bun's default is ~128 MB. Same ceiling, enforced before we parse.
const MAX_BODY_BYTES = 4 * 1024 * 1024;

const mcpBodyLimit = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: (c) =>
    c.json(
      {
        jsonrpc: "2.0",
        error: { code: -32600, message: "Request body too large" },
        id: null,
      },
      413
    ),
});

export function createApp(): AppContext {
  const app = new Hono();

  app.use("*", async (c, next) => {
    const path = c.req.path;
    if (path === "/health") {
      await next();
      return;
    }

    const tracer = trace.getTracer("mcp-server");
    const span = tracer.startSpan(`${c.req.method} ${path}`);

    await context.with(trace.setSpan(context.active(), span), async () => {
      const requestId = c.req.header("x-request-id") || randomUUID();
      const start = performance.now();
      c.header("x-request-id", requestId);

      const clientIp =
        c.req.header("cf-connecting-ip") ||
        c.req.header("x-real-ip") ||
        c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
        "";
      const userAgent = c.req.header("user-agent") || "";

      try {
        // Bind the request id (client-supplied x-request-id or the minted one)
        // for the whole downstream call tree so tool handlers, the logger mixin,
        // and outbound backend calls all share it via getRequestId(). Also bind
        // client attribution for PostHog: the stateless transport gives a
        // tools/call request no access to the initialize-time clientInfo (each
        // POST gets its own throwaway McpServer), so user_agent is the only
        // per-request client signal analytics.ts can reliably attach.
        await runWithRequestId(requestId, () =>
          runWithClientAttribution(
            { client_user_agent: userAgent || undefined },
            () => next()
          )
        );

        const duration_ms = Math.round(performance.now() - start);
        const logFields: Record<string, unknown> = {
          request_id: requestId,
          method: c.req.method,
          path,
          status_code: c.res.status,
          duration_ms,
        };
        if (clientIp) logFields.client_ip = clientIp;
        if (userAgent) logFields.user_agent = userAgent;

        const userId = c.get("userId") as string | undefined;
        if (userId) logFields.user_id = userId;

        const jsonrpcMethod = c.get("jsonrpcMethod") as string | undefined;
        if (jsonrpcMethod) logFields.jsonrpc_method = jsonrpcMethod;
        const jsonrpcKind = c.get("jsonrpcKind") as string | undefined;
        if (jsonrpcKind) logFields.jsonrpc_kind = jsonrpcKind;

        const jwtTyp = c.get("jwtTyp") as string | undefined;
        if (jwtTyp) {
          logFields.jwt_typ = jwtTyp;
          logFields.jwt_has_client_id = c.get("jwtHasClientId");
        }

        const authToken = c.get("authToken") as string | undefined;
        if (authToken?.startsWith("od_live_")) {
          logFields.api_key_id = `...${authToken.slice(-8)}`;
        } else if (userId && userId !== "dev-user") {
          logFields.clerk_id = userId;
        }

        span.setAttributes({
          "http.method": c.req.method,
          "http.route": path,
          "http.status_code": c.res.status,
        });
        if (c.res.status >= 500) {
          span.setStatus({ code: SpanStatusCode.ERROR });
        }

        const status = c.res.status;
        if (status >= 500) {
          logger.error(logFields, "Request completed");
        } else if (status === 403 || status === 429) {
          logger.warn(logFields, "Request completed");
        } else {
          logger.info(logFields, "Request completed");
        }
      } catch (err) {
        span.setStatus({ code: SpanStatusCode.ERROR, message: String(err) });
        throw err;
      } finally {
        span.end();
      }
    });
  });

  // GET stays in allowMethods even though /mcp answers 405 to it: this middleware
  // is mounted on "*", and the OAuth discovery routes
  // (/.well-known/oauth-protected-resource and -authorization-server) are GETs
  // that browser-based MCP clients preflight cross-origin. Dropping GET here
  // would fail those preflights. The 405 handler is the actual enforcement point
  // for /mcp; CORS is not a method allowlist.
  //
  // Mcp-Session-Id is gone from allow/expose: the server is stateless and never
  // issues one, so advertising it would claim session support we don't have.
  //
  // Mcp-Protocol-Version, by contrast, MUST be allowed. The SDK client sets it
  // unconditionally in _commonHeaders (client/streamableHttp.js:69-71) once a
  // protocol version is known, so a browser-based client preflights POST /mcp
  // with it in Access-Control-Request-Headers. Omitting it fails the preflight
  // and the request never leaves the browser -- invisible in our logs, because
  // nothing reaches us. It was missing here before the stateless work too;
  // corsOrigin defaults to "*", so the gap is live for every origin.
  app.use(
    "*",
    cors({
      origin: config.corsOrigin,
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: [
        "Content-Type",
        "Authorization",
        "X-API-Key",
        "Mcp-Protocol-Version",
        // The 2026-07-28 client sends both on every modern POST, so they fail
        // the preflight the same way Mcp-Protocol-Version did.
        "Mcp-Method",
        "Mcp-Name",
      ],
      // Browser clients must read the 401 challenge to start OAuth discovery.
      exposeHeaders: ["WWW-Authenticate"],
    })
  );

  /**
   * Origin allowlist, enforced as a 403.
   *
   * MCP `2026-07-28` (Streamable HTTP, Security & Endpoint): "Servers MUST
   * validate the `Origin` header on all incoming connections to prevent DNS
   * rebinding attacks... If the `Origin` header is present and invalid, servers
   * MUST respond with HTTP 403 Forbidden."
   *
   * cors() above does NOT do this. Hono's implementation sets
   * Access-Control-Allow-Origin when the origin matches and simply omits the
   * header when it doesn't -- there is no else branch, and the request still
   * runs (middleware/cors/index.js:39-42). That delegates enforcement to the
   * browser, so curl, a rebound DNS name, or any native client sails straight
   * through. Verified before this guard existed: a POST carrying
   * `Origin: https://evil.example.com` returned 200 and the full tool list.
   *
   * Runs ahead of auth and of the 405 handler so it applies to every method,
   * including the GET/DELETE paths that never reach the SDK transport (whose
   * own validateRequestHeaders only covers requests it handles).
   *
   * Absent Origin is allowed through: the spec conditions the 403 on the header
   * being "present and invalid", and non-browser clients (mcp-remote, CLI
   * tooling) legitimately send none. Auth remains the control for those.
   */
  app.use("*", async (c, next) => {
    const allowed = config.allowedOrigins;
    const origin = c.req.header("origin");
    if (!origin) return next();
    if (allowed.length === 0) {
      // Dev accepts unauthenticated calls as dev-user, so a rebinding page
      // could drive tools against a dev box. Unset in dev means loopback only.
      if (!config.isDev || isLoopbackOrigin(origin)) return next();
    } else if (allowed.includes(origin)) {
      return next();
    }

    logger.warn(
      { origin, method: c.req.method, path: c.req.path },
      "Rejected request with disallowed Origin"
    );
    return c.json(
      {
        jsonrpc: "2.0",
        error: { code: -32000, message: "Invalid Origin header" },
        id: null,
      },
      403
    );
  });

  app.onError((err, c) => {
    logger.error(
      { err, method: c.req.method, path: c.req.path },
      "Unhandled error"
    );
    return c.json(
      {
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal error" },
        id: null,
      },
      500
    );
  });

  app.get("/health", (c) => {
    return c.json({ status: "ok", version: VERSION });
  });

  registerOAuthMetadataRoutes(app);

  const authMiddleware = createAuthMiddleware();

  /**
   * Stateless MCP handler: every request gets its own McpServer + transport
   * pair, and no session state is kept between requests.
   *
   * This is the model MCP spec revision 2026-07-28 standardized -- no
   * `initialize` handshake, no `Mcp-Session-Id`. Since the SDK v2 migration we
   * serve that revision for real, not just its shape: `modernHandler` answers
   * envelope traffic (Mcp-Method/Mcp-Name headers, server/discover, resultType,
   * cache hints) and the legacy leg below keeps answering the 2025-era
   * handshake (2025-11-25 down to 2024-10-07) that claude.ai and the ChatGPT
   * connector still speak. Both legs share one `createMcpServer` factory, so a
   * tool is defined once and served to both eras.
   *
   * It replaces a session map
   * plus a transparent stale-session recovery path that was papering over
   * clients holding session IDs across our restarts (measured: 769 recoveries
   * in 30 days across 93 distinct session IDs, each one paying a synthetic
   * initialize plus a body replay on the request's critical path).
   *
   * Construction cost is ~1.67ms warm (14 tools, 3 prompts, 7 App resources).
   * The one thing that would make it expensive -- reading the ~1.1MB App bundle
   * -- is memoized in mcp-app/loader.ts; keep it that way.
   *
   * Cross-request state that legitimately survives here does so at module scope,
   * not per-server: see core/result-cache.ts, whose singleton is what lets the
   * App's fetch_query_result page a prior query_sql result.
   */
  /**
   * Modern leg: MCP revision 2026-07-28.
   *
   * `legacy: "reject"` makes this handler modern-only on purpose. The default
   * (`"stateless"`) would happily serve 2025-era traffic too, but it builds its
   * own transport with only `sessionIdGenerator: undefined` -- no
   * `enableJsonResponse` -- so every legacy response would switch from
   * `application/json` to an SSE `text/event-stream` frame. claude.ai and the
   * ChatGPT connector are live on the legacy handshake, so that content-type
   * flip is exactly the change we must not ship. Instead we classify with
   * `isLegacyRequest` and keep the existing transport wiring for legacy, which
   * is the composition upstream documents for this case.
   *
   * The factory runs once per request. Auth rides in through `authInfo`, which
   * `createMcpHandler` passes through untouched (it never reads request headers
   * or verifies tokens itself -- our Hono middleware remains the only auth).
   */
  const modernHandler = createMcpHandler(
    (ctx) => {
      const token = ctx.authInfo?.token || undefined;
      const extra = ctx.authInfo?.extra as { userId?: string } | undefined;
      const server = createMcpServer(
        token,
        extra?.userId,
        ctx.requestInfo?.signal
      );
      // Match the legacy leg's log shape (err + method + path) so a modern-era
      // protocol error lands in Loki with route context instead of needing a
      // join against the request-completed line.
      const req = ctx.requestInfo;
      const path = req ? new URL(req.url).pathname : undefined;
      server.server.onerror = (error) => {
        logger.warn(
          { err: error, method: req?.method, path },
          "MCP protocol error"
        );
      };
      return server;
    },
    {
      onerror: (error) => {
        logger.warn({ err: error }, "MCP protocol error");
      },
      legacy: "reject",
    }
  );

  const mcpHandler = async (c: Context) => {
    const authToken = c.get("authToken");
    const userId = c.get("userId");

    // Parse before anything else: a malformed body answers as what it is -- a
    // client-side JSON-RPC parse error (-32700, HTTP 400), not a 500 via
    // app.onError at error level. Any authenticated caller can send garbage
    // repeatedly; that must not look like a server fault in the logs. Parsing
    // first also lets isLegacyRequest take the body via its parsedBody argument,
    // so the raw stream is read exactly once (the single-argument form would
    // clone the request and parse the body a second time internally).
    let body: unknown;
    if (c.req.method === "POST") {
      try {
        body = await c.req.json();
      } catch (err) {
        logger.warn(
          {
            err,
            method: c.req.method,
            path: c.req.path,
            content_length: c.req.header("content-length"),
          },
          "Malformed JSON-RPC request body"
        );
        return c.json(
          {
            jsonrpc: "2.0",
            error: { code: -32700, message: "Parse error: Invalid JSON" },
            id: null,
          },
          400
        );
      }
    }

    const legacy =
      c.req.method !== "POST" || (await isLegacyRequest(c.req.raw, body));

    const classification = classifyJsonRpcBody(body);
    c.set("jsonrpcMethod", classification?.jsonrpc_method);
    c.set("jsonrpcKind", classification?.jsonrpc_kind);

    // Protocol event captures.
    const resolvedUserId = resolveUserId(userId);
    const userAgent = c.req.header("user-agent") || "";
    if (classification?.methods.includes("initialize")) {
      captureInitialize(resolvedUserId, userAgent);
    }
    // Only capture tools/list for legacy clients -- modern clients fire it on
    // every reconnect.
    if (legacy && classification?.methods.includes("tools/list")) {
      captureToolsList(resolvedUserId, userAgent);
    }

    // Log tool call requests so we can see exactly what the agent sends.
    if (body && typeof body === "object" && !Array.isArray(body)) {
      const msg = body as Record<string, unknown>;
      if (msg.method === "tools/call") {
        logger.debug({ tool_call: msg.params }, "Tool call received");
      }
    }

    if (!legacy) {
      // `token` is required on AuthInfo, so an absent one is carried as "" and
      // mapped back to undefined in the factory (a real token is never empty).
      // createMcpServer's own dev defaults then apply exactly as before.
      const response = await modernHandler.fetch(c.req.raw, {
        authInfo: {
          token: authToken ?? "",
          clientId: "",
          scopes: [],
          extra: { userId },
        },
        parsedBody: body,
      });
      // Fire-and-forget: the reporter clones and parses the body, and a large
      // query result should not pay that parse before its first byte ships.
      void reportValidationFailures(body, response, userId);
      return response;
    }

    const server = createMcpServer(authToken, userId, c.req.raw.signal);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    // Protocol-level faults (invalid JSON-RPC shape, Not Acceptable, Unsupported
    // Media Type, ...) surface through the protocol's onerror once connect() takes
    // ownership of the transport callbacks. Client-driven, so warn -- not error.
    server.server.onerror = (error) => {
      logger.warn(
        { err: error, method: c.req.method, path: c.req.path },
        "MCP protocol error"
      );
    };
    await server.connect(transport);

    const response = await transport.handleRequest(c.req.raw, {
      parsedBody: body,
    });
    void reportValidationFailures(body, response, userId);
    return response;
  };

  /**
   * Reject GET and DELETE before the transport sees them. Both are dead
   * protocol surface once the server is stateless, and each is actively harmful
   * if left to the SDK:
   *
   * GET -- `enableJsonResponse` does NOT cover it. The SDK's handleGetRequest
   * checks Accept then unconditionally opens a `text/event-stream`, and under
   * `sessionIdGenerator: undefined` its session validation short-circuits too.
   * So an idle GET would pin a fresh McpServer for as long as the proxy's idle
   * timeout allows (Traefik: 1h) with no session sweep left to reap it. We never
   * push server-initiated messages, so the stream has no purpose.
   *
   * DELETE -- the SDK would close the transport this very request just created
   * and return 200, reporting success for terminating a session that never
   * existed.
   *
   * These run BEHIND authMiddleware on purpose. An unauthenticated GET /mcp is a
   * documented OAuth discovery entry point (AUTH.md: every auth failure answers
   * 401 with `WWW-Authenticate: Bearer resource_metadata="..."`), and clients use
   * that challenge to find our metadata. Answering 405 before auth would be a
   * terminal reply that leaves them nowhere to go, so auth gets to challenge
   * first and the 405 is only for callers who are already authenticated.
   */
  const rejectMethod = (c: Context) =>
    c.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message:
            "Method not allowed. This server is stateless: send requests as HTTP POST. " +
            "There is no session to resume or terminate, and no server-initiated stream.",
        },
        id: null,
      },
      405,
      { Allow: "POST, OPTIONS" }
    );

  // Every method except POST is rejected, so PUT/PATCH answer 405 too rather than
  // falling through to the transport (whose own 405 advertises a stale
  // `Allow: GET, POST, DELETE`).
  // /mcp-direct is the direct-to-Clerk OAuth canary (AUTH.md): identical
  // handling to /mcp, only its discovery metadata differs.
  app.on(
    ["GET", "DELETE", "PUT", "PATCH"],
    ["/mcp", "/mcp-direct", "/"],
    authMiddleware,
    rejectMethod
  );

  // Auth reads only headers, so it runs first: an unauthenticated caller gets
  // its 401 without the server buffering a body. The limit still applies
  // before mcpHandler parses anything.
  app.post("/mcp", authMiddleware, mcpBodyLimit, mcpHandler);
  app.post("/mcp-direct", authMiddleware, mcpBodyLimit, mcpHandler);
  app.post("/", authMiddleware, mcpBodyLimit, mcpHandler);

  return { app };
}
