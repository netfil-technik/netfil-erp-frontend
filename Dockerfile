# Stage 1: Build the React Application
FROM node:20-alpine AS build

WORKDIR /app

# Build arguments with production defaults (relative URL keeps browser code decoupled from hostnames)
ARG VITE_API_URL=/api
ARG VITE_TITLE_IMAGE_URL=""
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_TITLE_IMAGE_URL=$VITE_TITLE_IMAGE_URL

# Install dependencies
COPY package.json package-lock.json* ./
RUN npm ci --prefer-offline --no-audit

# Copy source code and build
COPY . .
RUN npm run build

# Stage 2: Serve with lightweight Nginx
FROM nginx:1.25-alpine AS production

# Copy custom nginx configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy compiled assets from build stage
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
