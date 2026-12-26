# Releasing

Before 0.2.0, set up npm publishing (the `NPM_TOKEN` secret described below) and run `git revert 087f8642`. That commit points the setup docs, the Compose file and the Kubernetes manifest at the main branch and the `edge` image, because the site is live before the release is. Also remove the sentence about 0.2.0 from the [Datawrapper alternative post](../apps/site/src/content/blog/open-source-datawrapper-alternative.mdx).

Bump the root and every workspace version to the release version, the image tag in `deploy/kubernetes/openstudio.yaml` with them, and date the section in `CHANGELOG.md`. When the minor version changes, update the default tag in `deploy/compose.yaml` and the tags on the [Docker page](../apps/site/src/content/docs/self-hosting/docker.mdx); `apps/api/tests/deploy/publish-config.test.ts` checks the Compose file. `apps/api/scripts/check-tag.ts` checks that every workspace version matches the root version and that the tag is `v<version>`.

Push the release commit to main and wait for CI to pass on it, since both release workflows refuse a commit CI hasn't passed (`apps/api/scripts/check-ci.ts`). Then tag that commit and push the tag, replacing the example version:

```sh
git tag v0.2.0
git push origin v0.2.0
```

The tag starts two workflows. `docker.yml` tests and publishes the image for Linux amd64 and arm64. `release.yml` tests the packed builds and publishes the npm package and GitHub binary downloads. The npm step needs an `NPM_TOKEN` repository secret that may publish `@opendata-ai/openstudio`, and the `repository` in `apps/api/package.json` must be this repository, or npm refuses the package's provenance. Each push to main also publishes the image tagged `edge` after the Docker tests pass.

For the first release, make the GHCR package public in the GitHub package settings UI after it appears. Once the image is public, check the published tag can be pulled for both architectures:

```sh
docker pull --platform linux/amd64 ghcr.io/steamfield/openstudio:0.2.0
docker pull --platform linux/arm64 ghcr.io/steamfield/openstudio:0.2.0
```

Once the first release's downloads or npm package are up, add how to install them to `docs/local-mode.md`, and take their names out of the check in `apps/site/tests/build/build-blog-csp-analytics.test.ts` that keeps unpublished ones off the site.
