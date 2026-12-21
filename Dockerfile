# syntax=docker/dockerfile:1

# Exact versions resolved from the `devEngines` ranges in package.json.
ARG NODE_VERSION
ARG PNPM_VERSION

# build
FROM node:${NODE_VERSION:?required}-slim AS build

ARG PNPM_VERSION
RUN npm install --global "pnpm@${PNPM_VERSION:?required}"

RUN mkdir /app && chown -R node:node /app
WORKDIR /app

USER node

COPY --chown=node:node ./ ./

RUN CI=true pnpm install --frozen-lockfile --no-runtime

ENV NODE_ENV=production

ARG NUXT_PUBLIC_API_BASE_URL
ARG NUXT_PUBLIC_APP_BASE_URL
ARG NUXT_PUBLIC_BOTS
ARG NUXT_PUBLIC_GOOGLE_SITE_VERIFICATION
ARG NUXT_PUBLIC_MATOMO_BASE_URL
ARG NUXT_PUBLIC_MATOMO_ID
ARG NUXT_PUBLIC_REDMINE_ID

RUN pnpm run build

# serve
FROM node:${NODE_VERSION}-slim AS serve

RUN mkdir /app && chown -R node:node /app
WORKDIR /app

USER node

COPY --from=build --chown=node:node /app/.output ./

ENV NODE_ENV=production

EXPOSE 3000

CMD ["node", "./server/index.mjs"]
