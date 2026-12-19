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
RUN node -e 'const fs = require("node:fs"); fs.writeFileSync("apps/web/dist/version.json", JSON.stringify({ app: "swingclub-receiver", sha: process.env.GIT_SHA, builtAt: process.env.BUILD_TIME }, null, 2) + "\n");'

FROM nginx:1.27-bookworm
COPY deploy/nginx.conf /etc/nginx/nginx.conf
COPY --from=build --chown=nginx:nginx /app/apps/web/dist /usr/share/nginx/html

EXPOSE 8080
USER nginx
RUN nginx -t

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD curl -fsS http://127.0.0.1:8080/version.json >/dev/null || exit 1

ENTRYPOINT []
CMD ["nginx", "-g", "daemon off;"]
