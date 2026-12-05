# Quickstart Docker Compose

See `AGENTS.md` for running the stack and its tests.

## MySQL version

The all-in-one stack runs MySQL 8.0 unless you add `all-in-one/docker-compose.mysql84.yml` to switch it to 8.4:

```bash
./scripts/run-ee.sh -f ./all-in-one/docker-compose.yml -f ./all-in-one/docker-compose.mysql84.yml
```

For the standalone database started by `scripts/run-db-container.sh`, set `DEFAULT_DB_IMAGE=mysql:8.4`.

Community MySQL 8.0 reached end of life on April 30, 2026 and gets no more security fixes, so use 8.4 for anything
you keep. MySQL 8.4 needs service image tag `20260922-5480-signed` or later; the images pinned here already qualify.

Switching an existing database is a one-way upgrade. On its first start against the 8.0 data, the 8.4 server
upgrades the data directory in place, and 8.0 cannot read it afterwards. Take a `mysqldump` of the `pulumi`
database before switching. In the all-in-one stack, that data lives in the `db` container's own Docker volume, not
under `PULUMI_DATA_PATH`. Recreating the container with the 8.4 image keeps that volume, but `docker compose down`
followed by `up` starts from an empty database.

## Running images built from a pulumi-service checkout

`docker-compose.override.yml` (and `all-in-one/docker-compose.override.yml`)
run dev images instead of the published ones. pulumi-service builds its images
with Bazel, and the overrides expect them already loaded in the local docker
daemon under the tags `pulumi-local/<image>:linux-<arch>`. From a pulumi-service
checkout:

```bash
./tools/bazel run //tools/docker:load_service_linux_arm64
./tools/bazel run //tools/docker:load_console_linux_arm64
./tools/bazel run //tools/docker:load_migrations_linux_arm64   # all-in-one only
```

The services set `pull_policy: never`, so a missing tag fails instead of being
pulled from Docker Hub. Use `amd64` in place of `arm64` on x86 hosts and set
`PULUMI_DEV_IMAGE_ARCH=amd64` so compose looks for the matching tag (it
defaults to `arm64`). Then pass the override file with the base file, e.g.

```bash
./scripts/run-ee.sh -f ./all-in-one/docker-compose.yml -f ./all-in-one/docker-compose.override.yml
```
