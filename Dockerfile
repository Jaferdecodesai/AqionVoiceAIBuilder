FROM node:22.24.0-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=5173
EXPOSE 5173
CMD ["node", "server/dev-server.js"]
