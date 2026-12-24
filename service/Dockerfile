FROM node:26-alpine
WORKDIR /app
COPY scripts ./scripts
COPY service ./service
USER node
EXPOSE 8080
HEALTHCHECK CMD wget -qO- http://127.0.0.1:8080/health || exit 1
CMD ["node", "service/server.js"]
