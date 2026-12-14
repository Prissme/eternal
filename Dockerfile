FROM node:24-alpine

RUN apk add --no-cache tini

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY index.js ./

# La base SQLite vit dans /data : montez-y un volume persistant
RUN mkdir /data && chown node:node /data

ENV NODE_ENV=production DATA_DIR=/data OLD_FILE=/data/players.json
USER node

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "index.js"]
