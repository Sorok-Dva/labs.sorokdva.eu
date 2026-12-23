# Build from the root of the repository: docker build -f server/Dockerfile -t labs-census .
FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY src/shared/alias.ts src/shared/census.ts src/shared/consent.ts src/shared/gathering.ts src/shared/moments.ts src/shared/road.ts src/shared/stages.ts src/shared/writing.ts ./src/shared/
RUN mkdir /data && chown node:node /data
ENV HOST=0.0.0.0 PORT=4242 LABS_CENSUS=/data/census.sqlite
USER node
VOLUME /data
EXPOSE 4242
CMD ["node", "--disable-warning=ExperimentalWarning", "server/main.ts"]
