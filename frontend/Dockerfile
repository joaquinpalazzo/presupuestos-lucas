# -------- Build stage --------
FROM node:20-alpine AS build

WORKDIR /app

# Mismo origen: como nginx del frontend proxya /api/* al backend,
# el bundle puede usar rutas relativas (/api/...).
ENV REACT_APP_BACKEND_URL=""
ENV NODE_OPTIONS=--max-old-space-size=2048

COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --network-timeout 600000

COPY . .
RUN yarn build

# -------- Runtime stage --------
FROM nginx:alpine

RUN rm /etc/nginx/conf.d/default.conf
COPY docker-nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/build /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
