# Changelog

## [0.2.0] - Unreleased

### Upgrade notes

- Stop the old server before starting this one. Two servers no longer run on the same chart folder, and the new one waits a short time for the old one's claim before it refuses to start.
- `deploy/compose.yaml` now reads every setting from `.env`. A Compose file you copied for 0.1 keeps working, but it passes only the settings it lists. Take the new file to use the ones below.
- The Docker image writes its request log to stdout as well as to the log files. Set `OPENSTUDIO_LOG_STDOUT=0` to turn that off.
- The server warns at start about `OPENSTUDIO_` variables it doesn't read.

### Added

- Accounts mode for a team: members, roles, invites, password resets by mail or link, personal agent tokens, shared themes and an admin area.
- Organization sign-in over OpenID Connect with Microsoft Entra ID, Okta, Google and other providers. People can join by invite or by email domain, and passwords can be turned off.
- A first admin and workspace from settings, for servers set up without anyone at the keyboard.
- A cap on how long a sign-in lasts.
- Published charts at a stable address with versions and takedown, from the server itself or from an S3-compatible bucket. A server can move from its own disk to a bucket without breaking charts already in articles. The bucket can be shared through a prefix, the reader address can have a path, and AWS roles work in place of keys.
- Backups on a schedule, with a number to keep.
- An audit log of sign-ins, access changes and publications.
- `_FILE` variants for every secret, for Docker and Kubernetes secrets.
- A Kubernetes manifest, an AWS template for publishing through S3 and CloudFront, an example `.env`, and guides for setting up a team server.
- Projects for grouping charts, with search, filters, bulk actions and previews in the library.
- MCP tools that create, edit, file and draw charts, and links that open an OpenChart spec in Studio.
- Maps from place names or codes, chart sequences, social image sizes, and OpenData search with an assistant that uses your own model key.

### Changed

- The health check answers on any host name, so load balancers and Kubernetes probes work without a custom header.

## [0.1.0] - 2026-10-14

### Added

- Standalone OpenStudio browser app, extracted from OpenChart and consuming its published public packages.
- CSV/TSV/JSON imports, explicit data preparation, chart/table/map controls, suggestions and diagnostics, responsive preview, local drafts, undo/redo, portable projects and exports.
- GitHub Pages demo deployment after production tests pass at `/openstudio/` in desktop Chromium, throttled phone Chromium, narrow Chromium and WebKit.

### Fixed

- Source replacement, editing and grouping changes require explicit filtering or summarization when observations would otherwise be combined silently.
- Composition controls and suggestions retain transformed fields and the source preparation pipeline across recovery.
- Lollipop composition validates its supported axis orientation and preserves separate series.
- Delimited imports reject malformed quotes and correctly distinguish quoted tabs from TSV delimiters.
- Failed draft recovery preserves downloadable originals before autosave resumes; storage failures cannot overwrite the protected draft.
- Series color picker interactions produce one undoable edit instead of filling history with drag events.
- The deployed notice points to licenses included at the static artifact root.

### Privacy and hosting

- Imported data stays in the browser. Drafts use local storage, and downloaded project files preserve source data and preparation. The demo has no backend, accounts, cloud storage or collaboration service.
