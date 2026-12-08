# Releasing

Bump the root and every workspace version to the release version. `apps/api/scripts/check-tag.ts` checks that every workspace version matches the root version and that the tag is `v<version>`.

On main, tag the release commit and push the tag, replacing the example version:

```sh
git tag v0.1.0
git push origin v0.1.0
```

The tag starts two workflows. `docker.yml` tests and publishes the image for Linux amd64 and arm64. `release.yml` checks and publishes the npm package and GitHub binary downloads. Each push to main also publishes the image tagged `edge` after the Docker tests pass.

For the first release, make the GHCR package public in the GitHub package settings UI after it appears. Once the image is public, check the published tag can be pulled for both architectures:

```sh
docker pull --platform linux/amd64 ghcr.io/steamfield/openstudio:0.1.0
docker pull --platform linux/arm64 ghcr.io/steamfield/openstudio:0.1.0
```
