# SPDX-License-Identifier: GPL-3.0-or-later
# HOLO Sport — bản máy chủ (VPS). Xem docs/04-cai-dat-vps.md
# Build:  docker build -t holo-sport .
FROM node:26-bookworm-slim AS build
WORKDIR /src
# Node 25+ không còn corepack: cài pnpm đúng phiên bản trong package.json
RUN npm install -g pnpm@10.34.10
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY apps apps
COPY packages packages
COPY docs docs
RUN pnpm build

FROM node:26-bookworm-slim
ENV NODE_ENV=production \
    SP_MODE=server \
    SP_HOST=0.0.0.0 \
    SP_PORT=48060 \
    SP_DATA_DIR=/data \
    SP_WEB_DIR=/app/web \
    TZ=Asia/Ho_Chi_Minh
WORKDIR /app
COPY --from=build /src/apps/server/dist/main.cjs /src/apps/server/dist/main.cjs.LEGAL.txt ./server/
COPY --from=build /src/apps/web/dist ./web
COPY LICENSE ./
RUN mkdir -p /data /backup && chown node:node /data /backup
USER node
VOLUME ["/data"]
EXPOSE 48060
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.SP_PORT+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/main.cjs"]
