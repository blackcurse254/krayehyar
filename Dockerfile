FROM node:22-slim
WORKDIR /app
COPY package.json bun.lock ./
RUN npx -y bun@1 install --frozen-lockfile
COPY . .
RUN npm run build
ENV NODE_ENV=production PORT=3000
USER node
EXPOSE 3000
CMD ["node", "--import", "tsx", "server.ts"]
