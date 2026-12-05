FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY pyproject.toml ./
# Install deps only (source is bind-mounted in dev).
RUN pip install --no-cache-dir "fastapi>=0.115" "uvicorn[standard]>=0.30" "pydantic>=2.7" \
    "pydantic-settings>=2.3" "neo4j>=5.20" "cachetools>=5.3" "rapidfuzz>=3.9" "httpx>=0.27" \
    "sse-starlette>=2.1" "pytest>=8" "pytest-asyncio>=0.23" "ruff>=0.5"
COPY . .
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
