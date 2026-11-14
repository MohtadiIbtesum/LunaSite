FROM node:24-bookworm-slim AS web
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend ./
RUN npm run build

FROM python:3.14-slim
WORKDIR /app
COPY backend/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt
COPY backend backend
COPY scripts scripts
COPY data/catalog data/catalog
COPY --from=web /build/dist frontend/dist
ENV LUNASITE_DATA_DIR=/datasets/raw LUNASITE_PROCESSED_DIR=/datasets/processed
RUN useradd --uid 10001 --create-home lunasite && mkdir -p /datasets/raw /datasets/processed && chown -R lunasite /datasets
USER lunasite
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "backend.app.server:app", "--host", "0.0.0.0", "--port", "8000"]
