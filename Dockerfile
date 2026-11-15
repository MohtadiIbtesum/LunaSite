FROM node:24-bookworm-slim AS web
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend ./
RUN npm run build

FROM python:3.14-slim
WORKDIR /app
# Rasterio's GDAL wheel loads the system Expat library.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libexpat1 \
    && rm -rf /var/lib/apt/lists/*
COPY backend/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt \
    && python -c "import pyproj, rasterio, spiceypy"
COPY backend backend
COPY scripts scripts
COPY data/catalog data/catalog
ENV LUNASITE_DATA_DIR=/datasets/raw LUNASITE_PROCESSED_DIR=/datasets/processed
RUN useradd --uid 10001 --create-home lunasite && mkdir -p /datasets/raw /datasets/processed && chown -R lunasite /datasets
USER lunasite
ARG LUNASITE_BUNDLE_DATA=0
RUN if [ "$LUNASITE_BUNDLE_DATA" = "1" ]; then \
      python -u -m scripts.fetch_data && \
      python -u -m scripts.precompute_hillshade && \
      python -u -m scripts.precompute_grid --start 2028-08-05 --workers 1 && \
      python -u -m scripts.precompute_grid --start 2028-07-21 --workers 1; \
    fi
COPY --from=web /build/dist frontend/dist
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "backend.app.server:app", "--host", "0.0.0.0", "--port", "8000"]
