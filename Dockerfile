FROM node:24

WORKDIR /app

COPY package*.json ./
RUN npm ci --ignore-scripts
ENV PATH="/app/node_modules/.bin:${PATH}"

COPY . .
RUN npm run build

EXPOSE 8787

ENV NODE_ENV=production

CMD ["wrangler", "dev", "--port", "8787", "--ip", "0.0.0.0", "--local"]
