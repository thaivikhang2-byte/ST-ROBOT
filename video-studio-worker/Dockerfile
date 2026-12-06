FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg espeak-ng fonts-dejavu-core ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app/video-studio-worker
COPY video-studio-worker/package.json video-studio-worker/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --chown=node:node video-studio-worker/ ./
COPY --chown=node:node frontend/src/modules/video-studio/core/ /app/frontend/src/modules/video-studio/core/
RUN mkdir -p /tmp/strobot-video-studio && chown node:node /tmp/strobot-video-studio
USER node
ENV NODE_ENV=production PORT=8090
EXPOSE 8090
CMD ["node", "server.mjs"]
