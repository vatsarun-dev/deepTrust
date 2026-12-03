FROM node:24-bookworm-slim

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates ffmpeg perl python3 python3-venv \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN python3 -m venv /opt/deeptrust-venv \
    && /opt/deeptrust-venv/bin/pip install --no-cache-dir -r requirements.txt \
    && ln -s /opt/deeptrust-venv /app/.venv

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY tsconfig.json server.ts ./
COPY src ./src

RUN npm run build && npm prune --omit=dev

ENV NODE_ENV=production
ENV PYTHON_BIN=/opt/deeptrust-venv/bin/python

CMD ["node", "dist/server.js"]
