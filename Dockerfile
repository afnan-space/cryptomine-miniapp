FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
RUN apk add --no-cache nodejs
WORKDIR /app
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
COPY --from=builder /app/bot.mjs /app/bot.mjs
COPY --from=builder /app/src/assets/upgrade-banner.webp /app/src/assets/upgrade-banner.webp
EXPOSE 80
CMD sh -c "node /app/bot.mjs & exec nginx -g 'daemon off;'"
