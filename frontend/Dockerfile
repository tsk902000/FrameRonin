FROM node:20-alpine AS builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
COPY skills/frameronin-local/assets/hd2d/max-layouts.json /app/skills/frameronin-local/assets/hd2d/max-layouts.json
COPY skills/frameronin-local/assets/effects/official-catalog.json /app/skills/frameronin-local/assets/effects/official-catalog.json
COPY skills/frameronin-local/assets/equipment/weapon-ids.json /app/skills/frameronin-local/assets/equipment/weapon-ids.json
COPY skills/frameronin-local/assets/sequence/motions.json /app/skills/frameronin-local/assets/sequence/motions.json
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/frontend/dist /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
