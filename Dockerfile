FROM node:24-alpine AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home appuser
COPY server ./server
COPY --from=frontend /app/dist ./dist
USER appuser
EXPOSE 8000
CMD ["sh", "-c", "flask --app server.app:create_app init-db && exec gunicorn --workers 2 --bind 0.0.0.0:8000 'server.app:create_app()'"]
