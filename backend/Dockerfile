FROM node:20-alpine AS deps
WORKDIR /app
COPY backend/package.json ./backend/package.json
COPY package.json ./package.json
WORKDIR /app/backend
RUN npm install --omit=dev=false

FROM node:20-alpine AS build
WORKDIR /app/backend
COPY --from=deps /app/backend/node_modules ./node_modules
COPY backend/ ./
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/backend/package.json ./package.json
COPY --from=build /app/backend/node_modules ./node_modules
COPY --from=build /app/backend/dist ./dist
EXPOSE 4000
CMD ["node", "dist/index.js"]
