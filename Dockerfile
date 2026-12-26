# syntax=docker/dockerfile:1
# BUN_VERSION is read from package.json packageManager by the test and workflow.
# Both stages deliberately require the caller to supply the version.
ARG BUN_VERSION
FROM --platform=$BUILDPLATFORM oven/bun:${BUN_VERSION:?BUN_VERSION-must-be-set-from-package.json-packageManager} AS build
WORKDIR /src
COPY . .
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile --ignore-scripts
RUN bun run --cwd apps/api build

FROM oven/bun:${BUN_VERSION:?BUN_VERSION-must-be-set-from-package.json-packageManager}-slim
WORKDIR /app
COPY --from=build /src/apps/api/dist/main.js ./main.js
COPY --from=build /src/apps/api/dist/fonts ./fonts
COPY --from=build /src/apps/api/dist/web ./web
RUN mkdir -p /data && chown bun:bun /data
ENV OPENSTUDIO_DOCKER=1
# Container log collectors read stdout.
ENV OPENSTUDIO_LOG_STDOUT=1
USER bun
VOLUME /data
EXPOSE 6170
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=3 \
    CMD ["bun", "-e", "fetch('http://127.0.0.1:6170/_studio/v1/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["bun", "/app/main.js"]
CMD ["local", "/data", "--host", "0.0.0.0", "--no-open"]
