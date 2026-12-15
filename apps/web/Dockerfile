# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Campus Resolve web client — build stage
# ---------------------------------------------------------------------------
FROM node:20-alpine AS build

WORKDIR /repo

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts

COPY packages/shared packages/shared
COPY apps/web apps/web

ARG VITE_API_URL=""
ENV VITE_API_URL=$VITE_API_URL
ARG VITE_GOOGLE_CLIENT_ID=""
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID

RUN npm run build --workspace @campus-resolve/web

# ---------------------------------------------------------------------------
# Runtime stage — static files served by nginx
# ---------------------------------------------------------------------------
FROM nginx:1.27-alpine AS runtime

# The configuration is a template: the nginx entrypoint runs envsubst over it
# on every start. These defaults keep `docker compose` working unchanged;
# deployments that publish the API on another host override API_PROXY_URL.
ENV PORT=80
ENV API_PROXY_URL=http://api:4000

COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/templates/default.conf.template

# Remove the stock configuration so only the templated server block is loaded.
RUN rm -f /etc/nginx/conf.d/default.conf

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/" || exit 1

CMD ["nginx", "-g", "daemon off;"]
