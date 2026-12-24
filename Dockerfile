FROM node:20-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; fi
COPY . .
RUN mkdir -p /app/logs /app/.cache/realtime
ENV NODE_ENV=production \
    ACADEMIC_DATA_REQUIRE_KEY=1 \
    ACADEMIC_API_ALLOW_NON_LOOPBACK=1 \
    ACADEMIC_API_WORKERS=2 \
    ACADEMIC_API_RATE_LIMIT_PER_MINUTE=600 \
    ACADEMIC_API_DAILY_QUOTA=100000
EXPOSE 8787
USER node
CMD ["node", "api/server.js", "--host", "0.0.0.0", "--require-key"]
