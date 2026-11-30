# syntax=docker/dockerfile:1
# The production server image (#34, ADR 0005). Build from the repo root:
#
#   docker buildx build --platform linux/arm64 -f apps/server/Dockerfile -t prayerteam-server .
#
# It runs the TypeScript source with Node's type stripping, as in dev (#31),
# from a workspace pruned to the server and the packages it uses. The
# workspace layout is kept, not flattened with `pnpm deploy`: Node won't
# strip types from files under node_modules, and pnpm's symlinks resolve
# @prayerteam/* to packages/*/src outside it. The contract with deploy.sh is
# in deploy/README.md.

ARG NODE_IMAGE=node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530

# --- the server's slice of the monorepo ---------------------------------------
FROM ${NODE_IMAGE} AS prune
WORKDIR /repo
COPY . .
RUN npx --yes turbo@2.11.13 prune @prayerteam/server --docker

# --- production dependencies, then the source ------------------------------------
FROM ${NODE_IMAGE} AS install
WORKDIR /app
RUN corepack enable
COPY --from=prune /repo/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
  pnpm install --frozen-lockfile --prod --ignore-scripts
COPY --from=prune /repo/out/full/ .
# The RDS certificate authorities, so the server verifies the database's TLS
# certificate (src/production/config.ts). ADD from a URL writes mode 600.
ADD https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /rds/global-bundle.pem
RUN chmod 644 /rds/global-bundle.pem

# --- runtime ---------------------------------------------------------------------
FROM ${NODE_IMAGE}
ENV NODE_ENV=production
ENV DATABASE_CA_FILE=/usr/local/share/rds/global-bundle.pem
COPY --from=install /rds/ /usr/local/share/rds/
COPY --from=install --chown=root:root /app /app
COPY --chmod=755 apps/server/docker-entrypoint.sh /usr/local/bin/prayerteam
WORKDIR /app/apps/server
USER node
ENTRYPOINT ["prayerteam"]
CMD ["serve"]
