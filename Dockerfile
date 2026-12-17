FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1
RUN npm ci
COPY . .
RUN npm run build
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY LICENSE NOTICE TRADEMARKS.md /usr/share/nginx/html/
COPY licenses/ /usr/share/nginx/html/licenses/
EXPOSE 80
