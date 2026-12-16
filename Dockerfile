# Render 말고 다른 곳(Fly.io, Railway, 자체 서버 등)에 올릴 때
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
ENV PORT=3000 HTTPS_PORT=0 NODE_ENV=production
EXPOSE 3000
CMD ["node", "server.js"]
