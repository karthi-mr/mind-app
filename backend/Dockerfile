# syntax=docker/dockerfile:1
FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
RUN useradd --create-home --uid 1000 app && mkdir -p /data/uploads && chown app:app /data/uploads
COPY pyproject.toml ./

# ---- dev: adds test + lint tools; used by docker-compose.dev.yml and `make test`
FROM base AS dev
# Install only the dependencies (the package itself is imported from /app via PYTHONPATH).
RUN mkdir app && touch app/__init__.py && pip install ".[dev]" \
    && pip uninstall -y mindforge-backend && rm -rf app build
COPY . .
RUN chmod +x scripts/entrypoint.sh
USER app
ENTRYPOINT ["sh", "scripts/entrypoint.sh"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]

# ---- prod
FROM base AS prod
RUN mkdir app && touch app/__init__.py && pip install . \
    && pip uninstall -y mindforge-backend && rm -rf app build
COPY . .
RUN chmod +x scripts/entrypoint.sh
USER app
EXPOSE 8000
ENTRYPOINT ["sh", "scripts/entrypoint.sh"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
