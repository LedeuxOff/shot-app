# Сборка из корня монорепо: docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @shot/shared build \
 && pnpm --filter @shot/api exec prisma generate \
 && pnpm --filter @shot/api build \
 && pnpm --filter @shot/api deploy --prod /out \
 && cp -r apps/api/dist apps/api/prisma /out/

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /out .
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
