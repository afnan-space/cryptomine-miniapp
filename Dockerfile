FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
RUN apk add --no-cache nodejs
WORKDIR /app
ENV NODE_ENV=production
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
COPY --from=builder /app/node_modules /app/node_modules
COPY --from=builder /app/package.json /app/package.json
COPY --from=builder /app/db.mjs /app/db.mjs
COPY --from=builder /app/server.mjs /app/server.mjs
COPY --from=builder /app/bot.mjs /app/bot.mjs
COPY --from=builder /app/bot-core.mjs /app/bot-core.mjs
COPY --from=builder /app/admin-bot.mjs /app/admin-bot.mjs
COPY --from=builder /app/admin-notify.mjs /app/admin-notify.mjs
COPY --from=builder /app/user-notify.mjs /app/user-notify.mjs
COPY --from=builder /app/hot-wallet.mjs /app/hot-wallet.mjs
COPY --from=builder /app/receipt-generator.mjs /app/receipt-generator.mjs
COPY --from=builder /app/src/assets/bot-welcome.mp4 /app/src/assets/bot-welcome.mp4
COPY --from=builder /app/src/assets/customer-review-template.jpg /app/src/assets/customer-review-template.jpg
COPY --from=builder /app/src/assets/receipt-font.ttf /app/src/assets/receipt-font.ttf
EXPOSE 80
CMD sh -c "(while true; do node /app/server.mjs; sleep 2; done) & (while true; do node /app/bot.mjs; sleep 2; done) & (while true; do node /app/admin-bot.mjs; sleep 2; done) & exec nginx -g 'daemon off;'"
