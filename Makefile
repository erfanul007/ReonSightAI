.PHONY: dev migrate seed openapi pitch gate gate-backend gate-frontend

BACKEND := cd backend &&

dev:
	$(BACKEND) uv run uvicorn reonsight.main:app --reload --port 8000

migrate:
	$(BACKEND) uv run alembic upgrade head

seed:
	$(BACKEND) uv run python -m reonsight.scripts.seed

openapi:
	$(BACKEND) uv run python -m reonsight.scripts.export_openapi

# Static pitch deck in docs/pitch: open index.html, nothing has to run. Rebuild after editing features/pitch.
PITCH_PHOTOS := 1l7ird1l7ird1l7i j2dsl7j2dsl7j2ds
pitch:
	cd frontend && pnpm exec vite build --config vite.pitch.config.ts
	rm -rf docs/pitch/dataset docs/pitch/deck
	mkdir -p "docs/pitch/dataset/Hackathon Images"
	cp frontend/public/favicon.svg docs/pitch/
	cp -R frontend/public/deck docs/pitch/deck
	for p in $(PITCH_PHOTOS); do cp "data/data_reonic_big_hack/Hackathon Images/Gemini_Generated_Image_$$p.jpeg" "docs/pitch/dataset/Hackathon Images/"; done
	cd frontend && node scripts/pitch-pdf.mjs
	cp frontend/public/deck/ReonSight-pitch.pdf docs/pitch/deck/
	cp frontend/public/deck/ReonSight-pitch.pdf ReonSight-AI-Pitch-Deck.pdf

gate-backend:
	$(BACKEND) uv run ruff check . && uv run ruff format --check . && uv run pytest -q

# The frontend half runs once the frontend exists (spec decision 6).
gate-frontend:
	@if [ -f frontend/package.json ]; then cd frontend && pnpm lint && pnpm test && pnpm build; \
	else echo "gate-frontend: skipped (no frontend/package.json)"; fi

gate: gate-backend gate-frontend
