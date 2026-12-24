FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/golf-core/package.json packages/golf-core/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci

COPY packages/golf-core packages/golf-core
COPY apps/web apps/web

RUN npm run test:golf && RECEIVER_ONLY=1 npm run build
RUN rm -rf apps/web/dist/assets/reference apps/web/dist/assets/characters/*.source.txt

ARG GIT_SHA=dev
ARG BUILD_TIME=unknown
RUN node -e 'const fs = require("node:fs"); fs.writeFileSync("apps/web/dist/version.json", JSON.stringify({ app: "sofa-open-receiver", sha: process.env.GIT_SHA, builtAt: process.env.BUILD_TIME }, null, 2) + "\n");'

FROM node:24-bookworm-slim
WORKDIR /app

COPY deploy/package.json deploy/package-lock.json ./
RUN npm ci --omit=dev

COPY deploy/server.mjs ./server.mjs
COPY --from=build --chown=node:node /app/apps/web/dist ./public
COPY --chown=node:node deploy/controller-web ./public/controller

ENV NODE_ENV=production
ENV PORT=8080
ENV PUBLIC_DIR=/app/public

EXPOSE 8080
USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["node","-e","fetch('http://127.0.0.1:8080/version.json').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

ENTRYPOINT []
CMD ["node", "server.mjs"]
