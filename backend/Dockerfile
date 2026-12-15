FROM node:22.22.0-bookworm
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci && npm run generate
COPY . .
CMD ["sh", "-c", "npm run migrate && npm run seed:shipping && npm run seed:admin && npm run dev"]
