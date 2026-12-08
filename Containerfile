FROM docker.io/library/node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build
ENV SIMPUL_BIND_HOST=0.0.0.0
EXPOSE 4290
CMD ["npm","start"]

