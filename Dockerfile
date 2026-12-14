FROM node:24-alpine

RUN apk add --no-cache tini

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY index.js ./

ENV NODE_ENV=production
USER node

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "index.js"]
