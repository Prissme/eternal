FROM node:22-alpine

RUN apk add --no-cache tini

WORKDIR /app
RUN npm install --omit=dev --no-audit --no-fund discord.js@14

# Le code est du JavaScript malgré son nom : on le renomme dans l'image
COPY main.py ./index.js

# players.json est écrit dans le dossier courant : on le place dans /data
RUN mkdir /data && chown node:node /data
WORKDIR /data

ENV NODE_ENV=production
USER node

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "/app/index.js"]
