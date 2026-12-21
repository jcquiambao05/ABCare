# ABCare OmniFlow — Production image
# OCR is not included. AI is optional and runs outside this container.

# ── Stage 1: build the frontend and compile the server ─────────────────────
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# ── Stage 2: runtime packages only ─────────────────────────────────────────
FROM node:20-alpine AS packages
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ── Stage 3: final image, without compilers or build tools ─────────────────
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
# The database stores clinic time. Without this, waiting times and log times are 8 hours off.
ENV TZ=Asia/Manila
# Fixed inside the container. The port on the host is APP_PORT in .env
ENV PORT=3000

COPY package.json ./
COPY --from=packages /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/build ./build
RUN mkdir -p uploads/patients uploads/charts uploads/medications \
             uploads/prescriptions uploads/signatures

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "build/server.js"]
