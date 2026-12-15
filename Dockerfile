# syntax=docker/dockerfile:1
# Imagen de producción: servidor + cliente compilado. dfrotz NO se compila aquí: se monta
# desde el host (ver docker-compose.yml y docker-compose.prod.yml).
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci
COPY server/ server/
COPY client/ client/
RUN npm run build --workspace server \
 && npm run build --workspace client \
 && npm prune --omit=dev

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production \
    CLIENT_DIST=/app/client/dist \
    SAVE_TMP_DIR=/tmp/frotzia-saves
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/server/package.json ./server/package.json
COPY --from=build /app/client/dist ./client/dist
# Directorio temporal de saves por partida; el usuario "node" no es root.
RUN mkdir -p /tmp/frotzia-saves && chown node:node /tmp/frotzia-saves
USER node
EXPOSE 3000
CMD ["node", "server/dist/index.js"]
