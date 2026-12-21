# syntax=docker/dockerfile:1
# Imagen de producción y desarrollo: servidor, dfrotz compilado desde Frotz y cliente compilado.

# Etapa 1: compila dfrotz (objetivo `dumb`) desde el código fuente de Frotz con versión fijada.
# El SHA-256 comprueba que el tarball descargado es el esperado antes de compilarlo.
FROM debian:bookworm-slim AS dfrotz-build
ARG FROTZ_VERSION=2.55
ARG FROTZ_SHA256=a8c4c4d79a2aa9b39e0efbbd3e0803f1dc5ef36f75f2c2945e295d190575eb09
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN curl -fsSL -o frotz.tar.gz "https://gitlab.com/DavidGriffith/frotz/-/archive/${FROTZ_VERSION}/frotz-${FROTZ_VERSION}.tar.gz" \
 && echo "${FROTZ_SHA256}  frotz.tar.gz" | sha256sum -c - \
 && tar -xzf frotz.tar.gz \
 && cd "frotz-${FROTZ_VERSION}" \
 && make dumb \
 && install -m 0755 dfrotz /usr/local/bin/dfrotz

# Etapa 2: compila el paquete compartido de contratos y después servidor y cliente.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci
COPY shared/ shared/
COPY server/ server/
COPY client/ client/
# Los ficheros traídos del host (tar del despliegue) pueden llegar con permisos
# restrictivos; se normalizan para que el usuario "node" del runtime pueda leer
# cualquier asset servido (p. ej. client/src/assets/frotzia.svg copiado al compilar).
RUN chmod -R a+rX client server
RUN npm run build --workspace shared \
 && npm run build --workspace server \
 && npm run build --workspace client \
 && npm prune --omit=dev

# Etapa 3 (final): solo runtime de Node, dfrotz y artefactos compilados.
# @frotzia/shared solo aporta tipos: server/dist no lo importa en runtime y no se copia.
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production \
    DFROTZ_PATH=/usr/local/bin/dfrotz \
    CLIENT_DIST=/app/client/dist \
    SAVE_TMP_DIR=/tmp/frotzia-saves
WORKDIR /app
COPY --from=dfrotz-build /usr/local/bin/dfrotz /usr/local/bin/dfrotz
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/server/package.json ./server/package.json
COPY --from=build /app/client/dist ./client/dist
# Directorio temporal de saves por partida; el usuario "node" no es root.
RUN mkdir -p /tmp/frotzia-saves && chown node:node /tmp/frotzia-saves
USER node
EXPOSE 3000
CMD ["node", "server/dist/index.js"]
