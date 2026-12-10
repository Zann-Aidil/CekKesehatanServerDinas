FROM node:22-alpine

WORKDIR /app

COPY package.json tsconfig.json ./
RUN npm install

COPY src ./src
COPY sql ./sql

RUN npm run build

EXPOSE 3090

CMD ["npm", "start"]
