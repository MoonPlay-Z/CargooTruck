# ── Build ──────────────────────────────────────────────────────────────────────
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json tsconfig*.json nest-cli.json ./
RUN npm ci
COPY src ./src
RUN npm run build

# ── Runtime ────────────────────────────────────────────────────────────────────
FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY src/shared/infrastructure/persistence/migrations ./dist/shared/infrastructure/persistence/migrations
EXPOSE 3000
CMD ["node", "dist/main.js"]

# Desarrollo con hot reload; comparte dependencias y compilación con la etapa build.
FROM build AS development
ENV NODE_ENV=development
EXPOSE 3000
CMD ["npm", "run", "start:dev"]
