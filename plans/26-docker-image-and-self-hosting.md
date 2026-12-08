# 26. One Docker image on GHCR you can host

> **Status:** DRAFT
> **Progress:** Built 2026-12-05 through [deliver-docker-image.md](deliver-docker-image.md) on `deliver/docker-image` (tags `docker-image-phase-1`, `docker-image-phase-2`): public URL mode, the compose file with a Caddy profile, the GHCR workflow and the docs. Open questions decided: `ghcr.io/steamfield/openstudio`, public mode ships before RFC 12, first version 0.1.0, `/mcp` on whenever token mode is on. Merged to main 2026-12-08, with the Run OpenStudio docs brought up to date and a "What the server keeps" section on the Docker page. Not yet released: the `v0.1.0` tag, making the package public and the pull check remain. `v0.1.0` tagged 2026-12-08 on `0012aca6` and the image published, with the npm and binaries workflow held off for this tag. The package was made public the same day, and `0.1.0` pulled without credentials and ran healthy (health check passing, editor page 200) on amd64 and arm64.
> **Author:** Riley Hilliard
> **Date:** 2026-12-04
> **Phase:** 2 (a desk can run on it), ahead of 12
> **Depends on:** 16 local mode (done: the server, the file store, MCP and today's image). Blocks nothing; 12 ships its accounts into this image.
> **Product plan:** this document
> **Technical RFC:** not written (the work is small enough to go straight to an execution plan once the open decisions are made)
> **Execution plan:** [deliver-docker-image.md](deliver-docker-image.md)
> **Design boards:** none needed (no editor UI changes)

## TL;DR

Publish OpenStudio as one image at `ghcr.io/<owner>/openstudio` that serves the editor, the HTTP API, the MCP endpoint and the embed runtime from one container and one data folder. Make that image safe to put on a server behind a real domain, so a person or a small desk can run the whole stack with `docker compose up`. Accounts, roles and organization keys stay in RFC 12, which adds them to this same image later.

## Problem

### Who

The installer from RFC 12: a newsroom developer, an IT generalist at an NGO, or a technically comfortable editor with a VM, a spare machine or a home server. They know `docker compose`, they don't want to clone a TypeScript monorepo, and they want the thing at `https://charts.example.org`, not on `127.0.0.1`.

A second, smaller group: people who run agents (Claude Code, Codex) against OpenStudio's MCP endpoint from somewhere other than the machine the charts live on.

### What

An installer who wants to run OpenStudio on a server can't. There's no image to pull, and the image they can build from a clone refuses every request that doesn't arrive at `localhost`, so it only works on the machine it runs on or through an SSH tunnel.

### Evidence

Everything below was checked against `main` at `b542498`.

- No image has ever been published. `.github/workflows/docker.yml` publishes on `v*` tags only, and no `v*` tag exists locally or on `origin`. The GitHub packages API returns 404 for the package.
- The publish step would fail if a tag were pushed. It tags `ghcr.io/tryopendata/openstudio`, but the repository is `steamfield/openstudio`, and a workflow's `GITHUB_TOKEN` can only push packages under its own repository's owner.
- The docs say so. `apps/site/src/content/docs/self-hosting/docker.mdx`: "There's no published image yet, so you build it from a clone", followed by a `jq` command to read the Bun version out of `package.json` before `docker build`.
- The server can't sit behind a domain. `hostGuard` in `apps/api/src/guards.ts` accepts only `127.0.0.1`, `localhost` and `[::1]` as the Host header. That's the right guard for local mode (it stops DNS rebinding), but it rejects `charts.example.org` and every reverse proxy setup.
- The docs tell people not to expose it: "Keep the `127.0.0.1` binding. Publishing the port on every interface puts the server on your network, and the server's Host check doesn't stop clients that aren't browsers." Today's only access control is `--token`, a single shared secret meant for a shared machine.
- What the image already gets right, from local mode's phase 5: a slim multi-stage build, amd64 and arm64, a health check, a non-root user, one `/data` volume, provenance and an SBOM on publish, and `bun run test:docker` exercising the documented `docker run` flags on both platforms in CI. Most of the work is already done; the gaps are the last mile.

### Why now

Local mode, MCP and the assistant are merged, so the image now holds the whole product. RFC 12 is next in the order and promises "one published container image and a documented compose file". Shipping the image and the hosting basics first gives RFC 12 a distribution channel that's already proven, and gives early adopters something to run while accounts are built.

## Solution

### Jobs to be done

When I decide to try OpenStudio for my desk, I want to pull one image and have it running at our domain with HTTPS in a few minutes, so I can share a link with a colleague without building anything.

- Functional: pull, configure with environment variables, put behind HTTPS, upgrade by changing a tag, back up a folder.
- Emotional: this is a normal, boring container, like Plausible or Gitea. Nothing about it makes me nervous to expose.

### Core experience

The installer copies a compose file from the docs. It names the image by version, mounts one data folder, and sets two variables: the public URL and an access token. An optional `proxy` profile adds Caddy, which gets a TLS certificate for the public URL on its own. `docker compose --profile proxy up -d` and the editor is live at the domain.

The first visit asks for the token once, then remembers the browser with a secure session cookie, as `--token` already does on a shared machine today. Everything inside is the product as it exists: the library, the editor, Export, embeds, the assistant with each author's own key, and `/mcp` for agents, authenticated with the same token as a bearer header.

Running on a laptop doesn't change. With no public URL set, the image behaves exactly as local mode does now: bound for `127.0.0.1`, Host check on, token optional.

Upgrading is changing the tag and running `docker compose up -d`. Backing up is copying the data folder, since charts are plain files.

#### Entry point

The self-hosting docs page, which leads with `docker run ghcr.io/<owner>/openstudio:0.1` for a quick local try and the compose file for a server. The README and the landing page's "Run it yourself" section link to it.

#### Happy path

1. The installer copies the compose file, sets `OPENSTUDIO_PUBLIC_URL=https://charts.example.org` and a token, and points DNS at the machine.
2. `docker compose --profile proxy up -d`. The container turns healthy; Caddy gets a certificate.
3. They open the URL, paste the token once and land in an empty library.
4. They send the URL and the token to a colleague, who opens a chart the installer made.
5. They connect Claude Code to `https://charts.example.org/mcp` with the token, and the agent's edits appear in their open tab as named Undo steps.
6. A month later they change `0.1.0` to `0.2.0` in the compose file and run `docker compose up -d`; the charts are still there.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| Public URL set but no token | The container exits at start with one line: a server on a public URL needs `OPENSTUDIO_TOKEN` | Set a token |
| Request arrives for a host other than the public URL | 421 with a page naming the configured URL and the one requested | Fix the URL or the DNS |
| Public URL is `https://` but traffic arrives as plain HTTP without a proxy header | The start-up log and the health endpoint say the session cookie needs HTTPS | Use the proxy profile or terminate TLS in front |
| Data folder not writable | The container exits naming the path and the `--user` or `chown` fix (today's behavior, kept) | Fix permissions |
| Data folder written by a newer version | The container refuses to start and names both versions | Use the newer image, or restore a backup |
| Wrong token | The token page again, with "That token doesn't match" | Ask the installer |
| Two people edit the same chart | Corrected 2026-12-08: the chart lock is per browser (Web Locks), so two people in different browsers can both edit. Each sees the other's saves arrive, and a save over a change the editor hasn't seen is refused with the conflict notice | Reload, or keep a copy |

### What this is not

- Not accounts, roles, invite links or single sign-on. That's RFC 12. One shared token is the whole access model in v1, and the docs say plainly that it suits one person or a small trusted group.
- Not the organization assistant key or model allowlist (RFC 12's Assistant page). Each author still uses their own key.
- Not the landing site, the docs or the blog. Those stay a static deploy at studio.steamfield.io.
- Not a hosted service run by the project.
- Not Kubernetes manifests or a Helm chart. One container, one node.
- Not a second image. The local image and the hosted image are the same image with different settings.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Plausible, Umami | Published image, one compose file, configuration by environment, a base URL setting | The standard people expect for self-hosting in an afternoon | Plausible needs two databases |
| Gitea, Miniflux | One image, embedded storage, a root URL setting the server checks links against | Lowest running cost; upgrades by tag | Scaling up is a later migration |
| n8n | One image on a public registry, a host/URL setting, and a single basic-auth gate offered before full user management existed | Shows a shared-secret gate is an accepted first step for a tool that will later grow accounts | Its basic auth was replaced by real user management later, which is the path RFC 12 takes here |
| Excalidraw | One static image | Nothing to configure | No storage or server, so nothing to compare on access control |
| Datawrapper | SaaS only | Nothing to run | The editor can't be self-hosted on any plan (RFC 12's research) |

### User expectations

Self-hosters expect a public registry image tagged by version plus `latest`, both Linux architectures, configuration by environment variables rather than command arguments, a base URL setting, HTTPS through a reverse proxy they already know, and a compose file that works when pasted. The repository already meets the architecture, health check and non-root expectations; it misses the registry, the environment variables and the base URL.

## Scope

### Must have (v1)

- [ ] Publish to the repository owner's namespace (`ghcr.io/steamfield/openstudio`, or move the repository; see Open questions) and make the package public.
- [x] Cut the first release (`v0.1.0`) through the existing tag-gated workflow, and verify both architectures pull and run from GHCR on a clean machine.
- [ ] Configuration by environment variables for what the command line sets today, at least the data folder, the token and the public URL, with the command line still winning when both are given.
- [ ] A public URL mode: the Host check accepts the configured host (and still refuses every other one), links and the printed MCP line use the public URL, and the session cookie is `Secure`. Starting in this mode without a token is refused.
- [ ] Trust a reverse proxy's forwarded protocol only when told to, so the cookie and redirects are right behind Caddy, nginx or a load balancer.
- [ ] A documented compose file with an optional `proxy` profile (Caddy with automatic certificates).
- [ ] Rewrite the plan-26 marker pages after the first release: `apps/site/src/content/docs/self-hosting/docker.mdx` (Run it with Docker), `docs/local-mode.md` (Local mode), and `apps/site/src/content/docs/choose-how-to-run/compare.mdx` (Choose how to run it), and remove the pre-release first line of `apps/api/README.md`, which ships in the npm package. Replace clone builds where appropriate, remove the marker, and keep the honest limits of a shared token stated up front.
- [ ] Extend `bun run test:docker` to cover public URL mode: an allowed host, a refused host, start-up refused without a token, the `Secure` cookie, and `/mcp` with a bearer token.

### Should have (v1 if time, otherwise v1.1)

- [ ] An `edge` tag published from every green `main`, for testers.
- [ ] Image labels (`org.opencontainers.image.source`, version, licence) so GHCR links the package to the repository.
- [ ] A release checklist in `docs/` covering versioning, the tag, and the pull check.

### Won't have (this version)

- [ ] Accounts, roles, invites, SSO, the admin area and organization keys. RFC 12.
- [ ] Postgres or object storage. RFC 12 keeps the embedded store too.
- [ ] Docker Hub. GHCR only until someone asks.
- [ ] Automatic updates or an update checker.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Time from copying the compose file to an editor at a domain over HTTPS | Under 10 minutes for someone who has used Docker before | Timed run-through by two people who didn't build it |
| Releases that publish both architectures | Every `v*` tag | The `docker` workflow's publish job |
| Requests for a host that isn't the public URL | Always refused | `test:docker` case, on every pull request |
| A public URL start without a token | Never starts | `test:docker` case |
| Pulls of the image | Tracked, no target yet | GHCR package insights |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| A shared token over HTTPS is enough for early adopters until RFC 12 | Medium | Ask the first three desks that try it; the docs state the limit plainly |
| Local mode's file store and chart lock hold up with a few people at once over a network | Medium | A soak test with three browsers and an agent against one container |
| People want one image, not separate frontend and API containers | High | The product is one Bun process today; splitting it would be new work, not packaging |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| A server exposed with a weak token | Medium | High | Refuse tokens under a minimum length in public URL mode, generate one at first start when none is set and print it, rate-limit wrong tokens |
| Relaxing the Host check reopens DNS rebinding for local use | Low | High | Public URL mode accepts exactly one configured host; without it the guard is unchanged, and a test pins both |
| The token leaks through an agent config or a screenshot | Medium | Medium | Rotating it is a restart with a new value; the docs say so |
| RFC 12 wants a different configuration shape | Low | Medium | Settle variable names here with RFC 12's needs in view, before the first release |

## Open questions

- [ ] Release blocker: `install.sh` (line 17) points at `tryopendata/openstudio`, and `.github/workflows/docker.yml` publishes under `ghcr.io/tryopendata/openstudio`, while the repository owner is `steamfield/openstudio`. Settle the owner and align the installer, `.github/workflows/release.yml` release assets and the Docker workflow before publishing. Phase 4 of plan 27 leaves these release files unchanged.

- [ ] Where the image lives: `ghcr.io/steamfield/openstudio` (keep the repository where it is) or move the repository to `tryopendata` so the existing image name works. Decides the docs, the compose file and the README. Riley.
- [ ] Ship public URL mode before RFC 12's accounts, or publish the image for local use only and wait? This plan assumes the former. Riley.
- [ ] The first version number: `0.1.0` (today's workspace version) or a `1.0.0` that says the file format is stable. Riley.
- [ ] Whether `/mcp` should be on by default in public URL mode (the token is required there anyway) or need its own switch.

## Handoff

### For technical planning

Problem: an installer can't run OpenStudio on a server, because there's no published image and the server only answers `localhost`.

Goal: one public multi-arch image on GHCR that runs the whole product locally as it does today, and safely behind a domain with a token and HTTPS.

Scope: the Must have list above; accounts, the organization key proxy, other databases and Docker Hub are out.

Success criteria: the table above.

Technical constraints: keep `hostGuard`'s local behavior unchanged and covered; the command line keeps working and wins over environment variables; the health check stays on port 6170 inside the container; nothing new runs as root.

Dependencies: GHCR package visibility, set once by the owner in the GitHub UI after the first publish; Caddy's official image for the proxy profile.

Files to start from: `Dockerfile`, `.github/workflows/docker.yml`, `apps/api/src/guards.ts`, `apps/api/src/token.ts`, `apps/api/src/bin.ts`, `apps/api/tests/docker/`, `apps/site/src/content/docs/self-hosting/docker.mdx`, `docs/local-mode.md`.

### For design

No editor screens change. The token page, the wrong-host page and the start-up lines follow `DESIGN.md`'s copy rules: say what happened and the one fix.
