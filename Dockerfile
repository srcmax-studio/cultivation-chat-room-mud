FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/admin-web/package.json ./apps/admin-web/package.json
COPY apps/discord-bot/package.json ./apps/discord-bot/package.json
COPY apps/player-web/package.json ./apps/player-web/package.json
COPY packages/access-protocol/package.json ./packages/access-protocol/package.json
RUN npm install --global npm@11.6.2 && npm ci

FROM dependencies AS build
COPY tsconfig.json vitest.config.ts eslint.config.js ./
COPY apps ./apps
COPY packages ./packages
COPY scripts ./scripts
COPY src ./src
COPY cultivation-chat-room-promo.png ./cultivation-chat-room-promo.png
RUN npm run build

FROM node:22-bookworm-slim AS server
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm install --global npm@11.6.2 \
  && npm ci --omit=dev --workspaces=false \
  && npm cache clean --force
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node content ./content
USER node
EXPOSE 3000 3001 3002 3003
HEALTHCHECK --interval=10s --timeout=3s --retries=6 \
  CMD node -e "fetch('http://127.0.0.1:3002/readyz').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "dist/src/Main.js"]

FROM nginxinc/nginx-unprivileged:1.27-alpine AS player-web
COPY deploy/nginx/player-web.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/player-web/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --retries=6 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1

FROM nginxinc/nginx-unprivileged:1.27-alpine AS admin-web
COPY deploy/nginx/admin-web.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/admin-web/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --retries=6 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1

FROM node:22-bookworm-slim AS discord-bot
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/admin-web/package.json ./apps/admin-web/package.json
COPY apps/discord-bot/package.json ./apps/discord-bot/package.json
COPY apps/player-web/package.json ./apps/player-web/package.json
COPY packages/access-protocol/package.json ./packages/access-protocol/package.json
RUN npm install --global npm@11.6.2 \
  && npm ci --omit=dev --workspace @cultivation-mud/discord-bot --include-workspace-root=false \
  && npm cache clean --force
COPY --from=build --chown=node:node /app/apps/discord-bot/dist ./apps/discord-bot/dist
USER node
EXPOSE 3004
HEALTHCHECK --interval=10s --timeout=3s --retries=6 \
  CMD node -e "fetch('http://127.0.0.1:3004/readyz').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "apps/discord-bot/dist/main.js"]
