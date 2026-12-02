FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends poppler-utils fonts-liberation python3-fitz \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit
COPY servidor.mjs conferir-campo-visivel.py modelo.mjs pdf-ficticio.mjs index.html aplicativo.mjs estilo.css ./

USER node
CMD ["node", "servidor.mjs"]
