FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src/ ./src/
COPY feeds.yaml .
ENTRYPOINT ["node", "src/main.js"]
