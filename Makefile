.PHONY: dev migrate seed openapi gate gate-backend gate-frontend

BACKEND := cd backend &&

dev:
	$(BACKEND) uv run uvicorn reonsight.main:app --reload --port 8000

migrate:
	$(BACKEND) uv run alembic upgrade head

seed:
	$(BACKEND) uv run python -m reonsight.scripts.seed

openapi:
	$(BACKEND) uv run python -m reonsight.scripts.export_openapi

gate-backend:
	$(BACKEND) uv run ruff check . && uv run ruff format --check . && uv run pytest -q

# The frontend half runs once the frontend exists (spec decision 6).
gate-frontend:
	@if [ -f frontend/package.json ]; then cd frontend && pnpm lint && pnpm test && pnpm build; \
	else echo "gate-frontend: skipped (no frontend/package.json)"; fi

gate: gate-backend gate-frontend
