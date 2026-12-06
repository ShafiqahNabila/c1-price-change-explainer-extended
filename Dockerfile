# Production image (PR-1). Node.js 22 LTS. Build: docker compose build. Start: docker compose up -d
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS run
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 NUXT_DATA_DIR=/data \
    NUXT_LEGACY_EXPORT_DIR=/legacy/exports NUXT_LEGACY_COMPANY_DIR=/legacy/company_files
WORKDIR /app
COPY --from=build /app/.output ./.output
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/sample_data ./sample_data
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
STOPSIGNAL SIGTERM
CMD ["node", ".output/server/index.mjs"]
