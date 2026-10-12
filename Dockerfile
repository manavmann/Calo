# The production image: the API, serving the built web app on one origin.
# Railway builds it from the repo (see railway.json).
FROM node:24-slim

WORKDIR /app
# pnpm at the version package.json pins.
RUN corepack enable

COPY . .
# Every dependency, dev ones included: Vite builds the web app here, and the
# API runs its TypeScript directly with Node.
RUN pnpm install --frozen-lockfile && pnpm --filter @calo/web build

ENV NODE_ENV=production
# Migrations first, so a deploy with a schema change can't serve the old schema.
# railway.json repeats this as its start command, so a start command set in
# Railway's dashboard can't replace it.
CMD ["sh", "-c", "pnpm --filter @calo/api db:migrate && pnpm --filter @calo/api start"]
