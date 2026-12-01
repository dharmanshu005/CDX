# Build context = monorepo root
# Render: Root Directory empty, Dockerfile path = backend/Dockerfile

FROM node:20-alpine AS build
WORKDIR /app

COPY backend/package.json ./
# Need typescript + types for `npm run build`
RUN npm install

COPY backend/ ./
RUN npm run build \
  && test -f dist/index.js \
  && npm prune --omit=dev

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000

COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist

EXPOSE 4000
CMD ["node", "dist/index.js"]
