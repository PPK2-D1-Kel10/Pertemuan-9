# Lightweight Rp0-friendly Node.js 22 container for PraktiKu Pertemuan-9 Backend
# Kompatibel dengan Render Manual Web Service (Free), Hugging Face Spaces (Docker Free, port 7860),
# atau platform container gratis lainnya tanpa menyimpan secret di image.
FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit

COPY scripts ./scripts

ENV NODE_ENV=production
ENV P9_BACKEND_HOST=0.0.0.0
ENV PORT=7860

EXPOSE 7860

CMD ["node", "scripts/p9-backend-server.cjs"]
