# Build context must be the monorepo root (Render: leave Root Directory empty,
# set Dockerfile path to frontend/Dockerfile).

FROM node:20-alpine AS deps
WORKDIR /app
COPY frontend/package.json ./
RUN npm install

FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY frontend/ ./

ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ARG NEXT_PUBLIC_WS_URL=http://localhost:4000
ARG NEXT_PUBLIC_APP_NAME=SignalDesk
ARG NEXT_PUBLIC_SUPABASE_URL=
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY=

ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_WS_URL=$NEXT_PUBLIC_WS_URL
ENV NEXT_PUBLIC_APP_NAME=$NEXT_PUBLIC_APP_NAME
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL
ENV NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY
ENV NEXT_TELEMETRY_DISABLED=1

RUN npm run build \
  && if [ -f .next/standalone/server.js ]; then \
       echo "standalone layout: root server.js"; \
     elif [ -f .next/standalone/frontend/server.js ]; then \
       echo "standalone layout: frontend/server.js"; \
     else \
       echo "ERROR: server.js missing in standalone output" \
       && find .next/standalone -type f -name 'server.js' -o -type f | head -50 \
       && exit 1; \
     fi

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=build /app/.next/standalone ./
# Static assets must sit next to the standalone server entry
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# If Next nested under frontend/, also place static/public there
COPY --from=build /app/.next/static ./frontend/.next/static
COPY --from=build /app/public ./frontend/public

EXPOSE 3000
CMD ["sh", "-c", "if [ -f ./server.js ]; then exec node ./server.js; elif [ -f ./frontend/server.js ]; then exec node ./frontend/server.js; else echo 'server.js not found' && find . -name server.js && exit 1; fi"]
